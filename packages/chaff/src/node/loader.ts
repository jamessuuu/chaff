/**
 * Node-side materialization (SPEC §4): the only place that touches the
 * filesystem on the way INTO the engine. Everything I/O-shaped happens
 * here — reading entries, expanding globs, resolving @-imports to depth 4
 * with cycle-breaking, checking target existence — and core receives a
 * fully-materialized ContextSet.
 *
 * Determinism (SPEC §11): declared entries are sorted by display path
 * before materialization, so an entry-order shuffle in the config produces
 * a byte-identical Result. Import-materialized entries follow their
 * importer in DFS order, which is deterministic given the sorted roots.
 */
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { classifyEntry, inferKind } from "../core/classify.js";
import type { ChaffConfig, EntryDecl, SetDecl } from "../core/config.js";
import { ChaffError } from "../core/errors.js";
import { extractImportRefs } from "../core/imports.js";
import { buildLineIndex, normalizeText, utf8Length } from "../core/normalize.js";
import { parseMarkdown, type ParsedDoc } from "../core/parse.js";
import type {
  ContextSet,
  Entry,
  EntryKind,
  EntryOrigin,
  Harness,
  ImportRef,
  LoadClass,
} from "../core/types.js";
import { findConfig, loadConfig } from "./config-loader.js";
import { expandGlob, isGlobPattern } from "./glob.js";
import { parseInstructionsLog } from "./hook-log.js";
import { parse as parseYaml } from "yaml";
import { MAX_IMPORT_HOPS, MAX_SET_BYTES, MAX_SET_ENTRIES } from "../core/limits.js";

// Re-exported for backward compatibility: existing importers of these three
// constants from src/node/loader.js keep working (SPEC §9 limits now live
// in src/core/limits.js so the browser loader shares the same numbers).
export { MAX_IMPORT_HOPS, MAX_SET_BYTES, MAX_SET_ENTRIES };

export interface LoadSetOptions {
  /** Base directory: config discovery + relative path resolution. Defaults to process.cwd(). */
  cwd?: string;
  /** Explicit config path (default: chaff.config.{json,mjs,ts} in cwd). */
  config?: string;
  /** Analyze only this set id (default: every set in the config). */
  set?: string;
  /** Ad-hoc paths — override the config sets entirely (SPEC §5). */
  paths?: string[];
  /** Harness override (also the harness for path-based sets; default claude-code). */
  harness?: Harness;
  /** Model override for every loaded set. */
  model?: string;
  /** Resident-token budget override for every loaded set. */
  budgetTokens?: number;
  /** Decision 4: build the set from an InstructionsLoaded hook log. */
  fromInstructionsLog?: string;
  /** SPEC §9 warning channel (empty glob, log-shape mismatch, …). */
  onWarn?: (msg: string) => void;
  /** Printed notes (generic-harness undeclared load, …). */
  onNote?: (msg: string) => void;
}

export interface LoadedSets {
  sets: ContextSet[];
  /** The config that was loaded, when one was (CLI merges failOn/ignore/today). */
  config: ChaffConfig | null;
}

/** A file slated for materialization, before reading. */
interface DeclaredFile {
  displayPath: string;
  absPath: string;
  declaredKind?: EntryKind | undefined;
  declaredLoad?: LoadClass | undefined;
  origin: EntryOrigin;
}

// ---------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------

export async function loadSets(opts: LoadSetOptions = {}): Promise<LoadedSets> {
  const cwd = opts.cwd ?? process.cwd();

  if (opts.fromInstructionsLog !== undefined) {
    const fromLog = await loadFromInstructionsLog(opts.fromInstructionsLog, cwd, opts);
    if (fromLog !== null) return fromLog;
    // Shape mismatch degrades to modeled classification WITH a warning
    // (Decision 4) — fall through to config/paths loading.
  }

  if (opts.paths !== undefined && opts.paths.length > 0) {
    return { sets: [await loadPathsSet(opts.paths, cwd, opts)], config: null };
  }

  // Resolve an explicit --config against the passed-in `cwd`, not Node's
  // actual process.cwd() (which `loadConfig`'s internal path.resolve would
  // otherwise fall back to for a relative path) — the CLI's io.cwd always
  // equals process.cwd() so this never showed up there, but the programmatic
  // API contract ("root" governs relative resolution) demands it, and the
  // Action wiring (SPEC §5) now exercises an explicit --config directly.
  const configPath = opts.config !== undefined ? path.resolve(cwd, opts.config) : await findConfig(cwd);
  if (configPath === null) {
    throw new ChaffError(
      "CONFIG_INVALID",
      "no chaff.config.{json,mjs,ts} found and no paths given — run `chaff init` or pass file paths"
    );
  }
  const { config, configPath: absConfigPath } = await loadConfig(configPath);
  const root = path.dirname(absConfigPath);
  const harness = opts.harness ?? config.harness;

  const setIds = Object.keys(config.sets);
  const selected = opts.set !== undefined ? [opts.set] : setIds;
  const sets: ContextSet[] = [];
  for (const id of selected) {
    const decl = config.sets[id];
    if (decl === undefined) {
      throw new ChaffError(
        "CONFIG_INVALID",
        `set "${id}" not found in config (sets: ${setIds.join(", ")})`
      );
    }
    sets.push(await materializeConfigSet(id, decl, root, harness, opts));
  }
  return { sets, config };
}

/**
 * M1-compatible single-file loader: the file's directory is the set root.
 * Kept as the simplest programmatic entry point.
 */
export async function loadFileSet(
  filePath: string,
  opts: { cwd?: string } = {}
): Promise<ContextSet> {
  const { sets } = await loadSets({
    ...(opts.cwd !== undefined ? { cwd: opts.cwd } : {}),
    paths: [filePath],
  });
  const set = sets[0];
  if (set === undefined) throw new ChaffError("INTERNAL", "path set materialized to nothing");
  return set;
}

// ---------------------------------------------------------------------------
// Set builders
// ---------------------------------------------------------------------------

async function loadPathsSet(
  paths: readonly string[],
  cwd: string,
  opts: LoadSetOptions
): Promise<ContextSet> {
  const single = paths.length === 1;
  const firstAbs = path.resolve(cwd, (paths[0] ?? "").replaceAll("\\", "/"));
  const root = single ? path.dirname(firstAbs) : cwd;
  const harness = opts.harness ?? "claude-code";

  const declared: DeclaredFile[] = [];
  for (const p of paths) {
    const posix = p.replaceAll("\\", "/");
    const abs = resolveDeclaredPath(posix, root, cwd);
    await assertReadableFile(abs, p);
    declared.push({ displayPath: displayPathFor(abs, root, posix), absPath: abs, origin: "config" });
  }

  const id = single ? path.basename(firstAbs) : "cli";
  return materialize({
    id,
    root,
    harness,
    declared,
    resolveImports: harness === "claude-code",
    ...(opts.model !== undefined ? { model: opts.model } : {}),
    ...(opts.budgetTokens !== undefined ? { budget: { residentTokens: opts.budgetTokens } } : {}),
    ...(opts.onNote !== undefined ? { onNote: opts.onNote } : {}),
  });
}

async function materializeConfigSet(
  id: string,
  decl: SetDecl,
  root: string,
  harness: Harness,
  opts: LoadSetOptions
): Promise<ContextSet> {
  const declared: DeclaredFile[] = [];
  for (const entry of decl.entries) {
    declared.push(...(await expandEntryDecl(entry, root, opts)));
  }

  const model = opts.model ?? decl.model;
  const budget: ContextSet["budget"] = {};
  if (decl.budget?.residentTokens !== undefined) budget.residentTokens = decl.budget.residentTokens;
  if (decl.budget?.lines !== undefined) budget.lines = decl.budget.lines;
  if (opts.budgetTokens !== undefined) budget.residentTokens = opts.budgetTokens;

  return materialize({
    id,
    root,
    harness,
    declared,
    resolveImports: harness === "claude-code",
    ...(model !== undefined ? { model } : {}),
    ...(Object.keys(budget).length > 0 ? { budget } : {}),
    ...(opts.onNote !== undefined ? { onNote: opts.onNote } : {}),
  });
}

async function expandEntryDecl(
  decl: EntryDecl,
  root: string,
  opts: LoadSetOptions
): Promise<DeclaredFile[]> {
  const posix = decl.path.replaceAll("\\", "/");
  const shared = {
    ...(decl.kind !== undefined ? { declaredKind: decl.kind } : {}),
    ...(decl.load !== undefined ? { declaredLoad: decl.load } : {}),
  };

  if (isGlobPattern(posix)) {
    const matched = await expandGlob(root, posix);
    if (matched.length === 0) {
      // SPEC §9: a glob matching nothing is a warning, not an error —
      // an empty .claude/rules/ is normal.
      opts.onWarn?.(`glob matched no files: ${posix}`);
      return [];
    }
    return matched.map((rel) => ({
      displayPath: rel,
      absPath: path.join(root, rel),
      origin: "config" as const,
      ...shared,
    }));
  }

  const abs = resolveDeclaredPath(posix, root, root);
  // SPEC §9: a declared entry that is missing or unreadable is exit 2 —
  // a partial score is a wrong score.
  await assertReadableFile(abs, decl.path);
  return [{ displayPath: displayPathFor(abs, root, posix), absPath: abs, origin: "config", ...shared }];
}

async function loadFromInstructionsLog(
  logPath: string,
  cwd: string,
  opts: LoadSetOptions
): Promise<LoadedSets | null> {
  const abs = path.resolve(cwd, logPath);
  let raw: string;
  try {
    raw = await readFile(abs, "utf8");
  } catch {
    throw new ChaffError("ENTRY_UNREADABLE", `cannot read instructions log: ${logPath}`);
  }

  const parsed = parseInstructionsLog(raw);
  if (!parsed.ok) {
    opts.onWarn?.(
      `instructions log shape mismatch (${parsed.reason}) — falling back to modeled classification`
    );
    return null;
  }

  const root = cwd;
  const declared: DeclaredFile[] = [];
  const seen = new Set<string>();
  for (const inst of parsed.instructions) {
    if (inst.loaded === false) continue;
    const posix = inst.path.replaceAll("\\", "/");
    const absEntry = resolveDeclaredPath(posix, root, root);
    if (seen.has(absEntry)) continue;
    seen.add(absEntry);
    await assertReadableFile(absEntry, inst.path);
    declared.push({
      displayPath: displayPathFor(absEntry, root, posix),
      absPath: absEntry,
      origin: "hook-log",
      // Decision 4: the log IS the resident ground truth — these files loaded.
      declaredLoad: "resident",
    });
  }

  const set = await materialize({
    id: "instructions-log",
    root,
    harness: opts.harness ?? "claude-code",
    declared,
    // The hook log already names every file that loaded; recursing into
    // imports here would double-count what the harness already reported.
    resolveImports: false,
    ...(opts.model !== undefined ? { model: opts.model } : {}),
    ...(opts.budgetTokens !== undefined ? { budget: { residentTokens: opts.budgetTokens } } : {}),
    ...(opts.onNote !== undefined ? { onNote: opts.onNote } : {}),
  });
  return { sets: [set], config: null };
}

// ---------------------------------------------------------------------------
// Materialization core
// ---------------------------------------------------------------------------

interface MaterializeArgs {
  id: string;
  root: string;
  harness: Harness;
  declared: DeclaredFile[];
  resolveImports: boolean;
  model?: string;
  budget?: { residentTokens?: number; lines?: number };
  onNote?: (msg: string) => void;
}

async function materialize(args: MaterializeArgs): Promise<ContextSet> {
  // Determinism: sort declared files; dedupe by absolute path (first wins).
  const sorted = [...args.declared].sort((a, b) =>
    a.displayPath < b.displayPath ? -1 : a.displayPath > b.displayPath ? 1 : 0
  );
  const byAbs = new Map<string, DeclaredFile>();
  for (const d of sorted) if (!byAbs.has(d.absPath)) byAbs.set(d.absPath, d);
  const files = [...byAbs.values()];

  // Memory-dir pass: siblings of a declared MEMORY.md are topic files.
  const memoryDirs = new Set<string>();
  for (const f of files) {
    if (inferKind(f.displayPath) === "memory-index") memoryDirs.add(path.dirname(f.absPath));
  }

  const entries: Entry[] = [];
  const materializedAbs = new Set<string>();
  const chainStack: string[] = [];
  let totalBytes = 0;

  const guardCaps = (): void => {
    if (entries.length > MAX_SET_ENTRIES) {
      throw new ChaffError(
        "SET_TOO_LARGE",
        `set "${args.id}" exceeds ${String(MAX_SET_ENTRIES)} entries — this is a context set, not a codebase`
      );
    }
    if (totalBytes > MAX_SET_BYTES) {
      throw new ChaffError(
        "SET_TOO_LARGE",
        `set "${args.id}" exceeds 5 MB — this is a context set, not a codebase`
      );
    }
  };

  const addEntry = async (
    file: DeclaredFile,
    inherited: { load?: LoadClass; importedBy?: string; external?: boolean; hop: number }
  ): Promise<void> => {
    if (materializedAbs.has(file.absPath)) return; // each file counted once
    materializedAbs.add(file.absPath);

    const raw = await readFileChecked(file.absPath, file.displayPath);
    const text = normalizeText(raw);
    const bytes = utf8Length(text);
    totalBytes += bytes;

    const isToolDefs =
      file.declaredKind === "tool-defs" || inferKind(file.displayPath) === "tool-defs";

    let doc: ParsedDoc | null = null;
    let hasPathsFrontmatter = false;
    if (!isToolDefs) {
      doc = parseMarkdown(text);
      hasPathsFrontmatter = frontmatterHasPaths(doc);
    }

    const classified = classifyEntry(args.harness, {
      path: file.displayPath,
      declaredKind: file.declaredKind,
      declaredLoad: inherited.load ?? file.declaredLoad,
      hasPathsFrontmatter,
      inMemoryDir: memoryDirs.has(path.dirname(file.absPath)),
    });
    if (classified.note !== null) args.onNote?.(classified.note);

    const entry: Entry = {
      path: file.displayPath,
      kind: classified.kind,
      load: classified.load,
      origin: file.origin,
      bytes,
      text,
      ...(inherited.importedBy !== undefined ? { importedBy: inherited.importedBy } : {}),
      ...(inherited.external === true ? { external: true } : {}),
    };
    entries.push(entry);
    guardCaps();

    if (!args.resolveImports || isToolDefs || doc === null) return;

    const lineStarts = buildLineIndex(text);
    const baseDir = path.dirname(file.absPath);
    const refs: ImportRef[] = [];
    for (const rawRef of extractImportRefs(text, doc, lineStarts)) {
      const targetAbs = resolveImportTarget(rawRef.path, baseDir);
      const exists = await targetIsReadable(targetAbs);
      const external = !isUnderRoot(targetAbs, args.root);
      const cycle =
        exists.file && (targetAbs === file.absPath || chainStack.includes(targetAbs));
      const depthExceeded = exists.file && !cycle && inherited.hop + 1 > MAX_IMPORT_HOPS;

      refs.push({
        raw: rawRef.raw,
        path: rawRef.path,
        resolved: displayPathFor(targetAbs, args.root, rawRef.path),
        exists: exists.file || exists.dir,
        external,
        cycle,
        depthExceeded,
        charStart: rawRef.charStart,
        charEnd: rawRef.charEnd,
        span: rawRef.span,
      });

      if (exists.file && !cycle && !depthExceeded) {
        chainStack.push(file.absPath);
        await addEntry(
          {
            displayPath: displayPathFor(targetAbs, args.root, rawRef.path),
            absPath: targetAbs,
            origin: "import",
          },
          {
            // Imports are inlined at launch: they inherit the importer's class.
            load: classified.load,
            importedBy: file.displayPath,
            hop: inherited.hop + 1,
            ...(external || inherited.external === true ? { external: true } : {}),
          }
        );
        chainStack.pop();
      }
    }
    entry.imports = refs;
  };

  for (const file of files) {
    chainStack.length = 0;
    await addEntry(file, { hop: 0 });
  }

  return {
    id: args.id,
    harness: args.harness,
    root: args.root,
    entries,
    ...(args.model !== undefined ? { model: args.model } : {}),
    ...(args.budget !== undefined ? { budget: args.budget } : {}),
  };
}

// ---------------------------------------------------------------------------
// Path + file helpers
// ---------------------------------------------------------------------------

/** Documented import semantics (SPEC Appendix): relative, absolute, and ~/ home-relative. */
function resolveImportTarget(importPath: string, baseDir: string): string {
  return resolveDeclaredPath(importPath, baseDir, baseDir);
}

function resolveDeclaredPath(posixPath: string, base: string, cwdForAbs: string): string {
  if (posixPath === "~" || posixPath.startsWith("~/")) {
    return path.join(homedir(), posixPath.slice(2));
  }
  if (path.isAbsolute(posixPath)) return path.resolve(cwdForAbs, posixPath);
  return path.resolve(base, posixPath);
}

/**
 * The path a Result may carry (determinism, SPEC §11): root-relative POSIX
 * when inside the root, otherwise the path as written (`../x.md`,
 * `~/.claude/CLAUDE.md`) — never a machine-absolute path unless the author
 * themselves wrote one.
 */
function displayPathFor(resolvedAbs: string, root: string, asWritten: string): string {
  const rel = path.relative(root, resolvedAbs);
  if (rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel)) {
    return rel.replaceAll("\\", "/");
  }
  return asWritten.replaceAll("\\", "/");
}

function isUnderRoot(abs: string, root: string): boolean {
  const rel = path.relative(root, abs);
  return rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function frontmatterHasPaths(doc: ParsedDoc): boolean {
  if (doc.frontmatter === null) return false;
  try {
    const parsed: unknown = parseYaml(doc.frontmatter.value);
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.hasOwn(parsed, "paths")
    );
  } catch {
    return false; // invalid YAML → analyze lists the entry as not-analyzed
  }
}

async function assertReadableFile(abs: string, asWritten: string): Promise<void> {
  let ok = false;
  try {
    ok = (await stat(abs)).isFile();
  } catch {
    ok = false;
  }
  if (!ok) {
    throw new ChaffError("ENTRY_UNREADABLE", `cannot read entry: ${asWritten}`);
  }
}

async function readFileChecked(abs: string, asWritten: string): Promise<string> {
  try {
    return await readFile(abs, "utf8");
  } catch {
    throw new ChaffError("ENTRY_UNREADABLE", `cannot read entry: ${asWritten}`);
  }
}

async function targetIsReadable(abs: string): Promise<{ file: boolean; dir: boolean }> {
  try {
    const st = await stat(abs);
    return { file: st.isFile(), dir: st.isDirectory() };
  } catch {
    return { file: false, dir: false };
  }
}
