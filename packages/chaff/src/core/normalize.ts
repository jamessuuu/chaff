/**
 * Input normalization + position bookkeeping (SPEC §9 determinism contract:
 * same input, different OS → identical findings and identical byte offsets).
 *
 * All analysis runs over NORMALIZED text: a leading BOM is stripped and
 * CRLF / lone CR become LF before any span is computed. Spans carry both
 * 1-based line/column (in UTF-16 code units, matching editor columns for
 * ASCII and BMP text) and UTF-8 byte offsets into the normalized text.
 */
import type { Span } from "./result.js";

const encoder = new TextEncoder();

export function normalizeText(raw: string): string {
  let text = raw;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/** UTF-8 byte length of a JS string. */
export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

/** UTF-8 byte offset corresponding to a char (UTF-16 code unit) offset. */
export function byteOffsetAt(text: string, charOffset: number): number {
  return encoder.encode(text.slice(0, charOffset)).length;
}

/**
 * Char (UTF-16 code unit) offset for a UTF-8 byte offset into the same
 * normalized text; null when the byte offset does not land on a char
 * boundary. Deterministic linear scan; fine at context-file sizes.
 */
export function charOffsetAtByte(text: string, byteOffset: number): number | null {
  let bytes = 0;
  if (byteOffset === 0) return 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i);
    if (code === undefined) return null;
    const char = String.fromCodePoint(code);
    bytes += encoder.encode(char).length;
    i += char.length - 1;
    if (bytes === byteOffset) return i + 1;
    if (bytes > byteOffset) return null;
  }
  return bytes === byteOffset ? text.length : null;
}

/** Char offsets at which each line starts. Line n (1-based) starts at index n-1. */
export function buildLineIndex(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10 /* \n */) starts.push(i + 1);
  }
  return starts;
}

/** 1-based line/col for a char offset, via the greatest line start <= offset. */
export function positionAt(
  lineStarts: readonly number[],
  charOffset: number
): { line: number; col: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((lineStarts[mid] ?? 0) <= charOffset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: charOffset - (lineStarts[lo] ?? 0) + 1 };
}

/** Build a full Span (lines/cols + UTF-8 byte offsets) from char offsets. */
export function makeSpan(
  text: string,
  lineStarts: readonly number[],
  startChar: number,
  endChar: number
): Span {
  const start = positionAt(lineStarts, startChar);
  const end = positionAt(lineStarts, endChar);
  return {
    startLine: start.line,
    startCol: start.col,
    endLine: end.line,
    endCol: end.col,
    byteStart: byteOffsetAt(text, startChar),
    byteEnd: byteOffsetAt(text, endChar),
  };
}
