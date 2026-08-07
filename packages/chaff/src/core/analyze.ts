/**
 * The engine (SPEC §4/§5): `analyze(set, opts): Result` — pure, sync,
 * isomorphic. Consumes a fully-materialized ContextSet, returns a
 * schema-validated Result. No global state, no config discovery, no I/O.
 */
import { parse as parseYaml } from "yaml";

import { ChaffError } from "./errors.js";
import { computeMemoryCut, MEMORY_LINE_LIMIT } from "./memory.js";
import { buildLineIndex, makeSpan } from "./normalize.js";
import { parseMarkdown, type CharRange, type ParsedDoc } from "./parse.js";
import {
  FrontmatterSchema,
  ResultSchema,
  type EntryProfile,
  type Finding,
  type Result,
} from "./result.js";
import { getRule } from "./rules/registry.js";
import { RULESET_VERSION } from "./rules/registry.js";
import { stripRanges } from "./strip.js";
import { countRefTokens, REF_TOKENIZER } from "./tokens.js";
import type { ContextSet, Entry } from "./types.js";
import { CHAFF_VERSION } from "./version.js";

export interface AnalyzeOptions {
  /**
   * ISO date (YYYY-MM-DD) pinning date-relative behavior AND `analyzedAt`
   * (as <today>T00:00:00.000Z). Required for byte-identical output across
   * runs (SPEC §11 determinism eval); without it the system clock is used.
   */
  today?: string;
}

interface EntryComputation {
  entry: Entry;
  tokens: number;
  droppedTokens: number;
  /** Char ranges of the original text that are actually resident (kept segments, clipped at any read-limit cut). */
  residentRanges: CharRange[];
  findings: Finding[];
}

const TODAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function analyze(set: ContextSet, opts: AnalyzeOptions = {}): Result {
  if (opts.today !== undefined && !TODAY_RE.test(opts.today)) {
    throw new ChaffError(
      "CONFIG_INVALID",
      `--today must be an ISO date (YYYY-MM-DD), got: ${opts.today}`
    );
  }
  const analyzedAt =
    opts.today !== undefined ? `${opts.today}T00:00:00.000Z` : new Date().toISOString();

  const notAnalyzed: { path: string; reason: string }[] = [];
  const entryProfiles: EntryProfile[] = [];
  const allFindings: Finding[] = [];
  const computations: EntryComputation[] = [];

  let residentTokens = 0;
  let residentFiles = 0;
  let onDemandTokens = 0;
  let onDemandFiles = 0;
  let droppedTokens = 0;

  for (const entry of set.entries) {
    const doc = parseMarkdown(entry.text);
    const frontmatterProblem = validateFrontmatter(doc);
    if (frontmatterProblem !== null) {
      // SPEC §9: unparseable frontmatter → excluded from the score
      // denominator, listed under "not analyzed" with the reason.
      notAnalyzed.push({ path: entry.path, reason: frontmatterProblem });
      continue;
    }
    const computation = analyzeEntry(entry, doc);
    computations.push(computation);
    allFindings.push(...computation.findings);

    if (entry.load === "resident") {
      residentTokens += computation.tokens;
      residentFiles += 1;
    } else {
      onDemandTokens += computation.tokens;
      onDemandFiles += 1;
    }
    droppedTokens += computation.droppedTokens;
    entryProfiles.push({
      path: entry.path,
      kind: entry.kind,
      load: entry.load,
      tokens: computation.tokens,
      droppedTokens: computation.droppedTokens,
    });
  }

  // Deterministic order: file, then position, then rule id (ordinal compare).
  allFindings.sort(
    (a, b) =>
      compareStrings(a.file, b.file) ||
      a.span.byteStart - b.span.byteStart ||
      compareStrings(a.ruleId, b.ruleId)
  );

  const chaffTokens = computeChaffTokens(computations);
  const chaffPct =
    residentTokens === 0 ? 0 : Math.round((chaffTokens / residentTokens) * 1000) / 10;

  const result: Result = {
    formatVersion: 1,
    chaffVersion: CHAFF_VERSION,
    rulesetVersion: RULESET_VERSION,
    tokenizer: REF_TOKENIZER,
    calibration: null,
    pricingManifest: null,
    analyzedAt,
    sets: [
      {
        id: set.id,
        profile: {
          tokenizer: REF_TOKENIZER,
          resident: { tokens: residentTokens, files: residentFiles },
          onDemand: { tokens: onDemandTokens, files: onDemandFiles },
          dropped: { tokens: droppedTokens },
          entries: entryProfiles,
        },
        findings: allFindings,
        score: { residentTokens, chaffTokens, chaffPct },
        notAnalyzed,
      },
    ],
  };
  // Write boundary (SPEC §12.1): a Result never leaves core unvalidated.
  return ResultSchema.parse(result);
}

function validateFrontmatter(doc: ParsedDoc): string | null {
  if (doc.frontmatter === null) return null;
  let parsed: unknown;
  try {
    parsed = parseYaml(doc.frontmatter.value);
  } catch (err) {
    const detail = err instanceof Error ? err.message.split("\n")[0] ?? "parse error" : "parse error";
    return `invalid YAML frontmatter: ${detail}`;
  }
  if (parsed === null || parsed === undefined) return null; // empty frontmatter block
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    return "invalid YAML frontmatter: not a mapping";
  }
  const checked = FrontmatterSchema.safeParse(parsed);
  return checked.success ? null : "invalid YAML frontmatter: not a mapping";
}

function analyzeEntry(entry: Entry, doc: ParsedDoc): EntryComputation {
  const lineStarts = buildLineIndex(entry.text);
  const findings: Finding[] = [];

  let tokens: number;
  let dropped = 0;
  let residentRanges: CharRange[];

  if (entry.kind === "memory-index") {
    // SPEC §2 Decision 2: frontmatter/HTML comments are stripped before the
    // read-limit measurement; content past the cut is dropped, not resident.
    const cut = computeMemoryCut(entry.text, doc);
    tokens = countRefTokens(cut.kept);
    dropped = countRefTokens(cut.dropped);
    residentRanges = clipRanges(cut.stripped.segments, cut.cutOriginalOffset);
    if (cut.dropped.length > 0 && cut.reason !== null) {
      const rule = getRule("memory.index-over-read-limit");
      const limitHit =
        cut.reason === "lines" ? `${String(MEMORY_LINE_LIMIT)}-line limit` : "25 KB limit";
      findings.push({
        ruleId: rule.id,
        tier: rule.tier,
        evidence: rule.evidence,
        severity: rule.severity,
        message:
          `content past the documented read limit (${limitHit} hit first) is dropped on load — ` +
          `${String(dropped)} ref tok (${REF_TOKENIZER}) never reach the model`,
        file: entry.path,
        span: makeSpan(entry.text, lineStarts, cut.cutOriginalOffset, entry.text.length),
        load: entry.load,
        tokens: { count: dropped, tokenizer: REF_TOKENIZER },
      });
    }
  } else {
    // SPEC §2 Decision 2: block-level HTML comments are stripped before
    // injection, so they are excluded from resident counts.
    const stripped = stripRanges(entry.text, doc.blockHtmlComments);
    tokens = countRefTokens(stripped.text);
    residentRanges = stripped.segments;
  }

  for (const ref of entry.imports ?? []) {
    if (ref.exists) continue;
    const rule = getRule("import.broken-target");
    findings.push({
      ruleId: rule.id,
      tier: rule.tier,
      evidence: rule.evidence,
      severity: rule.severity,
      message: `${ref.raw} — import target not found: ${ref.resolved}`,
      file: entry.path,
      span: ref.span,
      load: entry.load,
      tokens: {
        count: countRefTokens(entry.text.slice(ref.charStart, ref.charEnd)),
        tokenizer: REF_TOKENIZER,
      },
    });
  }

  return { entry, tokens, droppedTokens: dropped, residentRanges, findings };
}

/**
 * SPEC §7 Decision 6 numerator: resident tokens under enforced-finding
 * spans, deduplicated. Overlapping spans are merged so two rules cannot
 * double-count one byte; on-demand and dropped tokens are excluded (the
 * intersection with the entry's resident ranges enforces that — the
 * memory rule's span lies entirely in the dropped region and contributes
 * nothing). Tokens are counted per merged, clipped span slice.
 */
function computeChaffTokens(computations: readonly EntryComputation[]): number {
  let total = 0;
  for (const c of computations) {
    if (c.entry.load !== "resident") continue;
    const spans: CharRange[] = [];
    for (const f of c.findings) {
      if (f.tier !== "enforced") continue;
      const range = findingCharRange(c, f);
      if (range !== null) spans.push(range);
    }
    if (spans.length === 0) continue;
    const merged = mergeRanges(spans);
    const clipped = intersectRanges(merged, c.residentRanges);
    for (const r of clipped) {
      total += countRefTokens(c.entry.text.slice(r.start, r.end));
    }
  }
  return total;
}

/** Recover the char range of a finding from its span byte offsets. M1 findings always carry exact char provenance via their producing rule. */
function findingCharRange(c: EntryComputation, f: Finding): CharRange | null {
  // Import findings carry char offsets on the ImportRef; the memory finding
  // covers the dropped region. Rather than thread rule-specific state, use
  // byte offsets: spans were built from char offsets over the same text, so
  // reverse-map deterministically.
  const text = c.entry.text;
  const start = charOffsetForByte(text, f.span.byteStart);
  const end = charOffsetForByte(text, f.span.byteEnd);
  if (start === null || end === null) return null;
  return { start, end };
}

const encoder = new TextEncoder();

function charOffsetForByte(text: string, byteOffset: number): number | null {
  // Deterministic linear scan; fine at context-file sizes (≤5 MB set cap).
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

function mergeRanges(ranges: readonly CharRange[]): CharRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: CharRange[] = [];
  for (const r of sorted) {
    const last = merged.at(-1);
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

function intersectRanges(a: readonly CharRange[], b: readonly CharRange[]): CharRange[] {
  const out: CharRange[] = [];
  for (const x of a) {
    for (const y of b) {
      const start = Math.max(x.start, y.start);
      const end = Math.min(x.end, y.end);
      if (start < end) out.push({ start, end });
    }
  }
  return out;
}

function clipRanges(ranges: readonly CharRange[], limit: number): CharRange[] {
  const out: CharRange[] = [];
  for (const r of ranges) {
    if (r.start >= limit) continue;
    out.push({ start: r.start, end: Math.min(r.end, limit) });
  }
  return out;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
