/**
 * @-import extraction (SPEC §3 / Appendix, documented Claude Code
 * semantics): `@path/to/import`, relative and absolute; import parsing
 * skips Markdown code spans and fenced code blocks. Extraction is pure —
 * resolving targets against the filesystem is the node loader's job.
 *
 * Matching contract (deterministic, pinned by unit tests):
 *  - `@` at line start or preceded by whitespace, followed by non-space
 *    path characters (so `user@example.com` never matches);
 *  - trailing sentence punctuation (`.,;:!?'")]}`) is not part of the path;
 *  - nothing inside code spans, fenced blocks, frontmatter, or block-level
 *    HTML comments is an import (the latter two never reach the model).
 */
import type { Span } from "./result.js";
import type { CharRange, ParsedDoc } from "./parse.js";
import { makeSpan } from "./normalize.js";

export interface RawImportRef {
  /** The token as written, including the leading `@`. */
  raw: string;
  /** The path as written (raw minus `@`). */
  path: string;
  charStart: number;
  charEnd: number;
  span: Span;
}

const IMPORT_RE = /(?:^|(?<=\s))@([^\s]+)/gm;
const TRAILING_PUNCTUATION = /[.,;:!?'")\]}]+$/;
const PATH_FIRST_CHAR = /^[A-Za-z0-9_~./\\-]/;

/** Replace masked ranges with spaces (newlines kept) so offsets are preserved. */
function maskText(text: string, ranges: readonly CharRange[]): string {
  if (ranges.length === 0) return text;
  const chars = text.split("");
  for (const range of ranges) {
    for (let i = range.start; i < range.end && i < chars.length; i++) {
      if (chars[i] !== "\n") chars[i] = " ";
    }
  }
  return chars.join("");
}

export function extractImportRefs(
  text: string,
  doc: ParsedDoc,
  lineStarts: readonly number[]
): RawImportRef[] {
  const masked = maskText(text, doc.importMask);
  const refs: RawImportRef[] = [];
  for (const match of masked.matchAll(IMPORT_RE)) {
    const captured = match[1] ?? "";
    const path = captured.replace(TRAILING_PUNCTUATION, "");
    if (path.length === 0 || !PATH_FIRST_CHAR.test(path)) continue;
    const charStart = match.index;
    const charEnd = charStart + 1 + path.length;
    refs.push({
      raw: `@${path}`,
      path,
      charStart,
      charEnd,
      span: makeSpan(text, lineStarts, charStart, charEnd),
    });
  }
  return refs;
}
