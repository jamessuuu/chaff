/**
 * duplication.cross-file / duplication.within-file (SPEC §6): normalized
 * 5-gram shingle similarity ≥ 0.8 between sections of co-loading RESIDENT
 * files (cross) or between two sections of one resident file (within).
 *
 * The comparison unit is a heading-delimited section of masked prose with
 * at least 30 words — small fragments produce degenerate shingle sets. The
 * finding lands on the LATER occurrence and names the earlier one; each
 * later section is flagged at most once against its best earlier match.
 */
import { makeSpan } from "../normalize.js";
import type { Finding } from "../result.js";
import { countRefTokens } from "../tokens.js";
import { jaccard, shingles, words, type Section } from "../prose.js";
import type { EntryRuleContext } from "./checks.js";
import { mkFinding } from "./checks.js";

export const DUPLICATION_MIN_WORDS = 30;
export const DUPLICATION_THRESHOLD = 0.8;

interface SectionUnit {
  ctx: EntryRuleContext;
  section: Section;
  shingleSet: Set<string>;
  /** Order index across the set: (entry order, section order). */
  order: number;
}

function unitsOf(ctx: EntryRuleContext, orderBase: number): SectionUnit[] {
  const out: SectionUnit[] = [];
  for (const [i, section] of ctx.sections.entries()) {
    const prose = ctx.prose.slice(section.contentRange.start, section.contentRange.end);
    const tokens = words(prose);
    if (tokens.length < DUPLICATION_MIN_WORDS) continue;
    out.push({ ctx, section, shingleSet: shingles(tokens), order: orderBase + i });
  }
  return out;
}

function label(unit: SectionUnit): string {
  return unit.section.heading === "" ? "the preamble" : `"${unit.section.heading}"`;
}

function flag(later: SectionUnit, earlier: SectionUnit, similarity: number, ruleId: string): Finding {
  const { ctx, section } = later;
  const pct = Math.round(similarity * 100);
  const where =
    ruleId === "duplication.cross-file"
      ? `${label(earlier)} in ${earlier.ctx.entry.path}`
      : `${label(earlier)} earlier in the same file`;
  return mkFinding(
    ruleId,
    ctx.entry,
    makeSpan(ctx.entry.text, ctx.lineStarts, section.range.start, section.range.end),
    `section ${label(later)} is a near-duplicate of ${where} (5-gram shingle similarity ${String(pct)}%) — the same instruction paid for twice`,
    countRefTokens(ctx.entry.text.slice(section.range.start, section.range.end))
  );
}

/**
 * Run duplication over the resident, non-external entries of one set.
 * Contexts must be passed in set order (determinism: the later entry gets
 * the finding).
 */
export function checkDuplication(contexts: readonly EntryRuleContext[]): Finding[] {
  const eligible = contexts.filter(
    (c) => c.entry.load === "resident" && c.entry.external !== true
  );
  const perEntry = eligible.map((c, i) => unitsOf(c, i * 10_000));
  const findings: Finding[] = [];

  const all = perEntry.flat();
  for (const later of all) {
    let best: { earlier: SectionUnit; similarity: number } | null = null;
    for (const earlier of all) {
      if (earlier.order >= later.order) continue;
      const similarity = jaccard(earlier.shingleSet, later.shingleSet);
      if (similarity < DUPLICATION_THRESHOLD) continue;
      if (best === null || similarity > best.similarity) best = { earlier, similarity };
    }
    if (best === null) continue;
    const crossFile = best.earlier.ctx.entry.path !== later.ctx.entry.path;
    findings.push(
      flag(later, best.earlier, best.similarity, crossFile ? "duplication.cross-file" : "duplication.within-file")
    );
  }
  return findings;
}
