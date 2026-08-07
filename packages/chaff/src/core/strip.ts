/**
 * Range stripping with provenance. Removing frontmatter / block HTML
 * comments must not lose the mapping back to the original text: spans in
 * findings always reference the original (normalized) file, even when the
 * measurement (SPEC §2 Decision 2, MEMORY.md read limit) runs on the
 * stripped text.
 */
import type { CharRange } from "./parse.js";

export interface StrippedText {
  /** The text with the ranges removed. */
  text: string;
  /** Kept ranges of the original text, in order (concatenation = text). */
  segments: CharRange[];
}

/**
 * Remove ranges from the text. Each removed range additionally consumes one
 * immediately-following newline so a stripped block does not leave a
 * phantom blank line behind (which would distort the 200-line measurement).
 */
export function stripRanges(original: string, remove: readonly CharRange[]): StrippedText {
  const sorted = [...remove].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: CharRange[] = [];
  for (const r of sorted) {
    let end = r.end;
    if (original.charCodeAt(end) === 10 /* \n */) end += 1;
    const last = merged.at(-1);
    if (last && r.start <= last.end) {
      last.end = Math.max(last.end, end);
    } else {
      merged.push({ start: r.start, end });
    }
  }
  const segments: CharRange[] = [];
  let cursor = 0;
  for (const r of merged) {
    if (r.start > cursor) segments.push({ start: cursor, end: r.start });
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < original.length) segments.push({ start: cursor, end: original.length });
  return {
    text: segments.map((s) => original.slice(s.start, s.end)).join(""),
    segments,
  };
}

/** Map an offset in the stripped text back to an offset in the original. */
export function mapStrippedToOriginal(stripped: StrippedText, strippedOffset: number): number {
  let remaining = strippedOffset;
  for (const seg of stripped.segments) {
    const len = seg.end - seg.start;
    if (remaining < len) return seg.start + remaining;
    remaining -= len;
  }
  const last = stripped.segments.at(-1);
  return last ? last.end : 0;
}
