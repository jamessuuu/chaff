/**
 * Node-side materialization (SPEC §4): the only place that touches the
 * filesystem on the way INTO the engine. Reads a file, normalizes it
 * (BOM strip, CRLF → LF — before any span exists), extracts @-import
 * references via the pure core extractor, and pre-checks target existence
 * so core can stay I/O-free.
 *
 * M1 scope: a single declared file becomes a one-entry ContextSet.
 * Config-driven sets, discovery, and full load classification land at M2.
 */
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { ChaffError } from "../core/errors.js";
import { extractImportRefs } from "../core/imports.js";
import { buildLineIndex, normalizeText, utf8Length } from "../core/normalize.js";
import { parseMarkdown } from "../core/parse.js";
import type { ContextSet, Entry, EntryKind, ImportRef } from "../core/types.js";

export interface LoadFileOptions {
  /** Base for resolving a relative input path. Defaults to process.cwd(). */
  cwd?: string;
}

/**
 * Kind inference by basename (M1). Full inference — discovery, config
 * `kind` declarations, shape-sniffed tool defs — lands at M2. Any other
 * markdown file declared on the CLI is treated as a resident
 * claude-md-style instruction file, which is what declaring it as the
 * analysis target asserts.
 */
const KIND_BY_BASENAME: Record<string, EntryKind> = {
  "CLAUDE.md": "claude-md",
  "CLAUDE.local.md": "claude-md",
  "AGENTS.md": "agents-md",
  "MEMORY.md": "memory-index",
};

export async function loadFileSet(
  filePath: string,
  opts: LoadFileOptions = {}
): Promise<ContextSet> {
  const cwd = opts.cwd ?? process.cwd();
  const abs = path.resolve(cwd, filePath);

  let raw: string;
  try {
    const st = await stat(abs);
    if (!st.isFile()) {
      throw new ChaffError("ENTRY_UNREADABLE", `not a file: ${filePath}`);
    }
    raw = await readFile(abs, "utf8");
  } catch (err) {
    if (err instanceof ChaffError) throw err;
    // SPEC §9: a declared entry that is missing or unreadable is exit 2 —
    // a partial score is a wrong score.
    throw new ChaffError("ENTRY_UNREADABLE", `cannot read entry: ${filePath}`);
  }

  const text = normalizeText(raw);
  const root = path.dirname(abs);
  const entryPath = path.basename(abs);
  const kind = KIND_BY_BASENAME[entryPath] ?? "claude-md";

  const doc = parseMarkdown(text);
  const lineStarts = buildLineIndex(text);
  const imports: ImportRef[] = [];
  for (const ref of extractImportRefs(text, doc, lineStarts)) {
    const resolvedAbs = resolveImportTarget(ref.path, root);
    imports.push({
      raw: ref.raw,
      path: ref.path,
      resolved: displayPath(resolvedAbs, root, ref.path),
      exists: await targetExists(resolvedAbs),
      charStart: ref.charStart,
      charEnd: ref.charEnd,
      span: ref.span,
    });
  }

  const entry: Entry = {
    path: entryPath,
    kind,
    load: "resident",
    origin: "config",
    bytes: utf8Length(text),
    text,
    imports,
  };

  return { id: entryPath, harness: "claude-code", root, entries: [entry] };
}

/** Documented semantics (SPEC Appendix): relative, absolute, and ~/ home-relative. */
function resolveImportTarget(importPath: string, baseDir: string): string {
  if (importPath === "~" || importPath.startsWith("~/")) {
    return path.join(homedir(), importPath.slice(2));
  }
  if (path.isAbsolute(importPath)) {
    return importPath;
  }
  return path.resolve(baseDir, importPath);
}

/**
 * The path a Result may carry: root-relative POSIX when inside the root,
 * otherwise the path as written — a Result never contains a
 * machine-absolute path (determinism, SPEC §11).
 */
function displayPath(resolvedAbs: string, root: string, asWritten: string): string {
  const rel = path.relative(root, resolvedAbs);
  if (rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel)) {
    return rel.replaceAll("\\", "/");
  }
  return asWritten;
}

async function targetExists(absPath: string): Promise<boolean> {
  try {
    const st = await stat(absPath);
    return st.isFile() || st.isDirectory();
  } catch {
    return false;
  }
}
