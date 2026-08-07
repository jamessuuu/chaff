/**
 * Prose view + section machinery for the heuristic rules (SPEC §6).
 *
 * Heuristics scan MASKED prose: code spans, fenced/indented code,
 * frontmatter, and block HTML comments are blanked (offsets preserved, so
 * every match maps straight back to a span in the original text). A date
 * inside a fence is not a stale date; a version in a code span is not a
 * pin — the same exclusion contract as @-import scanning (SPEC §9).
 */
import type { Heading, Nodes } from "mdast";
import type { CharRange, ParsedDoc } from "./parse.js";

/** Replace masked ranges with spaces (newlines kept) so offsets are preserved. */
export function maskText(text: string, ranges: readonly CharRange[]): string {
  if (ranges.length === 0) return text;
  const chars = text.split("");
  for (const range of ranges) {
    for (let i = range.start; i < range.end && i < chars.length; i++) {
      if (chars[i] !== "\n") chars[i] = " ";
    }
  }
  return chars.join("");
}

export interface Section {
  /** Heading text ("" for preamble content before the first heading). */
  heading: string;
  /** Heading depth (0 for the preamble). */
  depth: number;
  /** Char range of the whole section: heading through the last child before the next heading of same-or-shallower depth. */
  range: CharRange;
  /** Char range of the content (excludes the heading line). */
  contentRange: CharRange;
}

function headingText(node: Heading): string {
  const parts: string[] = [];
  const visit = (n: Nodes): void => {
    if ("value" in n && typeof n.value === "string") parts.push(n.value);
    if ("children" in n) for (const c of n.children) visit(c);
  };
  visit(node);
  return parts.join("");
}

/**
 * Split a document into heading-delimited sections. A section runs from
 * its heading to the next heading of the same or shallower depth. Content
 * before the first heading is a depth-0 preamble section.
 */
export function extractSections(text: string, doc: ParsedDoc): Section[] {
  interface Marker {
    heading: string;
    depth: number;
    start: number;
    contentStart: number;
  }
  const markers: Marker[] = [];
  for (const child of doc.root.children) {
    if (child.type === "heading") {
      const start = child.position?.start.offset;
      const end = child.position?.end.offset;
      if (start === undefined || end === undefined) continue;
      markers.push({
        heading: headingText(child),
        depth: child.depth,
        start,
        // Content starts after the heading line's newline.
        contentStart: Math.min(end + 1, text.length),
      });
    }
  }

  const sections: Section[] = [];
  const firstHeadingStart = markers[0]?.start ?? text.length;
  if (firstHeadingStart > 0) {
    sections.push({
      heading: "",
      depth: 0,
      range: { start: 0, end: firstHeadingStart },
      contentRange: { start: 0, end: firstHeadingStart },
    });
  }
  for (const [i, m] of markers.entries()) {
    // A section ends at the NEXT heading of any depth: each comparison unit
    // is one heading's own prose, which is the granularity duplication and
    // narrative analysis want.
    const end = markers[i + 1]?.start ?? text.length;
    sections.push({
      heading: m.heading,
      depth: m.depth,
      range: { start: m.start, end },
      contentRange: { start: Math.min(m.contentStart, end), end },
    });
  }
  return sections;
}

/**
 * Sentence split for imperative analysis: newline-separated bullets and
 * `.`/`!`/`?`-terminated runs each count as one sentence. Leading list
 * markers and emphasis tokens are stripped before the first-word check.
 */
export function splitSentences(prose: string): string[] {
  return prose
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[\s>*+-]+|^\d+[.)]\s*/g, "").replace(/^[#*_`~[\]]+/, "").trim())
    .filter((s) => s.length > 0);
}

/** Lowercased word tokens (letters/digits only) of a prose slice. */
export function words(prose: string): string[] {
  return prose.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? [];
}

/** 5-gram word shingles for near-duplicate detection (SPEC §6). */
export function shingles(tokens: readonly string[], n = 5): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= tokens.length; i++) {
    out.add(tokens.slice(i, i + n).join(" "));
  }
  return out;
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const s of a) if (b.has(s)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}
