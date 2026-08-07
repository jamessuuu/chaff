/**
 * MEMORY.md read-limit accounting (SPEC §2 Decision 2 / Appendix).
 * Documented Claude Code behavior: the first 200 lines or the first 25KB,
 * whichever comes first, is loaded; everything past the limit is dropped on
 * the next load; frontmatter and HTML comments are stripped BEFORE that
 * measurement.
 *
 * Two documented-ambiguity choices, pinned here and by unit tests:
 *  - "25KB" is read as 25 * 1024 bytes (UTF-8);
 *  - a line that would cross the byte cap is dropped entirely (the cut
 *    lands on a line boundary, never mid-line).
 */
import type { ParsedDoc } from "./parse.js";
import type { CharRange } from "./parse.js";
import { utf8Length } from "./normalize.js";
import { stripRanges, mapStrippedToOriginal, type StrippedText } from "./strip.js";

export const MEMORY_LINE_LIMIT = 200;
export const MEMORY_BYTE_LIMIT = 25 * 1024;

export interface MemoryCut {
  /** Stripped text that loads (measured after frontmatter/comment stripping). */
  kept: string;
  /** Stripped text past the limit — dropped on load, never reaches the model. */
  dropped: string;
  /** Char offset in the ORIGINAL text where the dropped region begins (text length when nothing is dropped). */
  cutOriginalOffset: number;
  /** Which limit cut first; null when the file fits. */
  reason: "lines" | "bytes" | null;
  /** The stripped view (kept + dropped) with provenance segments. */
  stripped: StrippedText;
}

export function computeMemoryCut(original: string, doc: ParsedDoc): MemoryCut {
  const remove: CharRange[] = [...doc.blockHtmlComments];
  if (doc.frontmatter) remove.push(doc.frontmatter.range);
  const stripped = stripRanges(original, remove);

  const lines = stripped.text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let lineNo = 0;
  let bytes = 0;
  let offset = 0;
  let reason: "lines" | "bytes" | null = null;

  for (const line of lines) {
    lineNo += 1;
    if (lineNo > MEMORY_LINE_LIMIT) {
      reason = "lines";
      break;
    }
    const lineBytes = utf8Length(line);
    if (bytes + lineBytes > MEMORY_BYTE_LIMIT) {
      reason = "bytes";
      break;
    }
    bytes += lineBytes;
    offset += line.length;
  }

  if (reason === null) {
    return {
      kept: stripped.text,
      dropped: "",
      cutOriginalOffset: original.length,
      reason: null,
      stripped,
    };
  }
  return {
    kept: stripped.text.slice(0, offset),
    dropped: stripped.text.slice(offset),
    cutOriginalOffset: mapStrippedToOriginal(stripped, offset),
    reason,
    stripped,
  };
}
