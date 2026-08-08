/**
 * Browser-side materialization (SPEC §10): the in-memory equivalent of
 * `src/node/loader.ts`'s `materialize()`, backed by a Map of already-read
 * file text instead of the filesystem. This is what lets `/analyze` build a
 * real `ContextSet` from pasted text or a dropped folder — nothing is
 * uploaded, nothing is read outside what the visitor's browser handed us —
 * and feed it to the exact same `analyze()` the CLI calls.
 *
 * Pure (SPEC §4: no `node:*`): path resolution uses `./posix-path.js`
 * instead of `node:path`, and "reading" a file is a Map lookup instead of
 * `fs.readFile`. Synchronous by construction — every byte is already in
 * memory before this runs.
 */
import { parse as parseYaml } from "yaml";

import { classifyEntry, inferKind } from "./classify.js";
import { ChaffError } from "./errors.js";
import { extractImportRefs } from "./imports.js";
import { MAX_BROWSER_FILE_BYTES, MAX_IMPORT_HOPS, MAX_SET_BYTES, MAX_SET_ENTRIES } from "./limits.js";
import { buildLineIndex, normalizeText, utf8Length } from "./normalize.js";
import { parseMarkdown, type ParsedDoc } from "./parse.js";
import { posixDirname, posixEscapesRoot, posixJoin, posixIsAbsolute, posixNormalize } from "./posix-path.js";
import type { ContextSet, Entry, EntryKind, EntryOrigin, Harness, ImportRef, LoadClass } from "./types.js";

/** One dropped/pasted file: a root-relative POSIX path and its raw text. */
export interface BrowserFile {
  path: string;
  text: string;
  /** Declared kind — overrides path-based inference, mirroring `EntryDecl.kind`. */
  kind?: EntryKind;
  /** Declared load class — overrides harness inference, mirroring `EntryDecl.load`. */
  load?: LoadClass;
}

export interface BuildBrowserSetOptions {
  /** Defaults to "browser". */
  id?: string;
  /** Defaults to "claude-code" — the documented, cited profile (Decision 1). */
  harness?: Harness;
  model?: string;
  budgetTokens?: number;
  /** SPEC §9 note channel (generic-harness undeclared load, …). */
  onNote?: (msg: string) => void;
}

function stripLeadingSlash(p: string): string {
  return p.startsWith("/") ? p.slice(1) : p;
}

/** Normalize a dropped file's path the way `webkitdirectory` / DataTransfer hand it to us. */
function normalizePath(p: string): string {
  return stripLeadingSlash(p.replaceAll("\\", "/")).replace(/^\.\//, "");
}

interface DeclaredFile {
  path: string;
  origin: EntryOrigin;
}

/**
 * Build a fully-materialized `ContextSet` from files already in memory.
 * Mirrors `src/node/loader.ts`'s determinism contract: declared files are
 * sorted by path and deduped (first wins) before materialization, so file
 * order in the drop/paste never changes the output.
 */
export function buildBrowserContextSet(
  files: readonly BrowserFile[],
  opts: BuildBrowserSetOptions = {}
): ContextSet {
  const harness = opts.harness ?? "claude-code";
  const byPath = new Map<string, { text: string; kind?: EntryKind; load?: LoadClass }>();
  for (const f of files) {
    const p = normalizePath(f.path);
    if (p.length === 0) continue;
    const text = normalizeText(f.text);
    if (utf8Length(text) > MAX_BROWSER_FILE_BYTES) {
      throw new ChaffError(
        "SET_TOO_LARGE",
        `file too large for the browser worker (2 MB per-file cap): ${p}`
      );
    }
    if (!byPath.has(p)) {
      byPath.set(p, { text, ...(f.kind !== undefined ? { kind: f.kind } : {}), ...(f.load !== undefined ? { load: f.load } : {}) });
    }
  }

  const sortedPaths = [...byPath.keys()].sort();
  const declared: DeclaredFile[] = sortedPaths.map((path) => ({ path, origin: "config" as const }));

  // Memory-dir pass: siblings of a declared MEMORY.md are memory-topic files.
  const memoryDirs = new Set<string>();
  for (const path of sortedPaths) {
    if (inferKind(path) === "memory-index") memoryDirs.add(posixDirname(path));
  }

  const entries: Entry[] = [];
  const materialized = new Set<string>();
  const chainStack: string[] = [];
  let totalBytes = 0;

  const guardCaps = (): void => {
    if (entries.length > MAX_SET_ENTRIES) {
      throw new ChaffError(
        "SET_TOO_LARGE",
        `set exceeds ${String(MAX_SET_ENTRIES)} entries — this is a context set, not a codebase`
      );
    }
    if (totalBytes > MAX_SET_BYTES) {
      throw new ChaffError("SET_TOO_LARGE", "set exceeds 5 MB — this is a context set, not a codebase");
    }
  };

  const addEntry = (
    file: DeclaredFile,
    inherited: { load?: LoadClass; importedBy?: string; external?: boolean; hop: number }
  ): void => {
    if (materialized.has(file.path)) return; // each file counted once
    materialized.add(file.path);

    const record = byPath.get(file.path);
    if (record === undefined) return; // resolved but not in the provided set (shouldn't happen: caller-checked)
    const { text, kind: declaredKind, load: declaredLoad } = record;
    const bytes = utf8Length(text);
    totalBytes += bytes;

    const isToolDefs = declaredKind === "tool-defs" || inferKind(file.path) === "tool-defs";
    let doc: ParsedDoc | null = null;
    let hasPathsFrontmatter = false;
    if (!isToolDefs) {
      doc = parseMarkdown(text);
      hasPathsFrontmatter = frontmatterHasPaths(doc);
    }

    const classified = classifyEntry(harness, {
      path: file.path,
      declaredKind,
      // Imports are inlined at launch and inherit the importer's class
      // (Decision 1); that takes priority over this file's own declared
      // load. Falls back to the file's own hint for top-level entries.
      declaredLoad: inherited.load ?? declaredLoad,
      hasPathsFrontmatter,
      inMemoryDir: memoryDirs.has(posixDirname(file.path)),
    });
    if (classified.note !== null) opts.onNote?.(classified.note);

    const entry: Entry = {
      path: file.path,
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

    if (isToolDefs || doc === null) return;

    const lineStarts = buildLineIndex(text);
    const baseDir = posixDirname(file.path);
    const refs: ImportRef[] = [];
    for (const rawRef of extractImportRefs(text, doc, lineStarts)) {
      const resolved = resolveImportTarget(rawRef.path, baseDir);
      if (resolved === null) {
        // `~/` (home) and `/` (absolute) targets have no meaning without a
        // real filesystem — unresolved and external by construction.
        refs.push({
          raw: rawRef.raw,
          path: rawRef.path,
          resolved: rawRef.path,
          exists: false,
          external: true,
          cycle: false,
          depthExceeded: false,
          charStart: rawRef.charStart,
          charEnd: rawRef.charEnd,
          span: rawRef.span,
        });
        continue;
      }

      const targetExists = byPath.has(resolved.path);
      const cycle = targetExists && (resolved.path === file.path || chainStack.includes(resolved.path));
      const depthExceeded = targetExists && !cycle && inherited.hop + 1 > MAX_IMPORT_HOPS;

      refs.push({
        raw: rawRef.raw,
        path: rawRef.path,
        resolved: resolved.path,
        exists: targetExists,
        external: resolved.external,
        cycle,
        depthExceeded,
        charStart: rawRef.charStart,
        charEnd: rawRef.charEnd,
        span: rawRef.span,
      });

      if (targetExists && !cycle && !depthExceeded) {
        chainStack.push(file.path);
        addEntry(
          { path: resolved.path, origin: "import" },
          {
            load: classified.load, // imports are inlined at launch: inherit the importer's class
            importedBy: file.path,
            hop: inherited.hop + 1,
            ...(resolved.external || inherited.external === true ? { external: true } : {}),
          }
        );
        chainStack.pop();
      }
    }
    entry.imports = refs;
  };

  for (const file of declared) {
    chainStack.length = 0;
    addEntry(file, { hop: 0 });
  }

  const budget: ContextSet["budget"] = {};
  if (opts.budgetTokens !== undefined) budget.residentTokens = opts.budgetTokens;

  return {
    id: opts.id ?? "browser",
    harness,
    root: "/",
    entries,
    ...(opts.model !== undefined ? { model: opts.model } : {}),
    ...(Object.keys(budget).length > 0 ? { budget } : {}),
  };
}

/**
 * Resolve an `@`-import target against the in-memory file map. Relative and
 * `./`/`../` paths resolve against the importer's directory; `~/` (home) and
 * `/` (absolute) paths have no meaning without a real filesystem, so they
 * are reported as external and unresolved — honest about what a browser
 * drop can see, never a guess (SPEC §9).
 */
function resolveImportTarget(importPath: string, baseDir: string): { path: string; external: boolean } | null {
  if (importPath === "~" || importPath.startsWith("~/") || posixIsAbsolute(importPath)) {
    return null;
  }
  const joined = posixJoin(baseDir, importPath);
  const normalized = posixNormalize(joined);
  return { path: normalized, external: posixEscapesRoot(normalized) };
}

function frontmatterHasPaths(doc: ParsedDoc): boolean {
  if (doc.frontmatter === null) return false;
  try {
    const parsed: unknown = parseYaml(doc.frontmatter.value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) && Object.hasOwn(parsed, "paths");
  } catch {
    return false; // invalid YAML → analyze lists the entry as not-analyzed
  }
}
