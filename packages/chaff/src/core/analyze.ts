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
  type SetResult,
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
  /** Run only these rule ids (CLI --only). Validated by the CLI. */
  only?: readonly string[];
  /** Suppress these rule ids (config.ignore ∪ CLI --ignore). */
  ignore?: readonly string[];
}

export interface EntryComputation {
  entry: Entry;
  doc: ParsedDoc | null;
  lineStarts: readonly number[];
  tokens: number;
  droppedTokens: number;
  descriptionTokens: number;
  commentTokens: number;
  lines: number;
  /** Char ranges of the original text that are actually resident (kept segments, clipped at any read-limit cut). */
  residentRanges: CharRange[];
  findings: Finding[];
}

const TODAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function analyze(set: ContextSet, opts: AnalyzeOptions = {}): Result {
  return analyzeSets([set], opts);
}

export function analyzeSets(sets: readonly ContextSet[], opts: AnalyzeOptions = {}): Result {
  if (opts.today !== undefined && !TODAY_RE.test(opts.today)) {
    throw new ChaffError(
      "CONFIG_INVALID",
      `--today must be an ISO date (YYYY-MM-DD), got: ${opts.today}`
    );
  }
  const analyzedAt =
    opts.today !== undefined ? `${opts.today}T00:00:00.000Z` : new Date().toISOString();

  const result: Result = {
    formatVersion: 1,
    chaffVersion: CHAFF_VERSION,
    rulesetVersion: RULESET_VERSION,
    tokenizer: REF_TOKENIZER,
    calibration: null,
    pricingManifest: null,
    analyzedAt,
    sets: sets.map((set) => analyzeOneSet(set, opts)),
  };
  // Write boundary (SPEC §12.1): a Result never leaves core unvalidated.
  return ResultSchema.parse(result);
}

/** Is this rule allowed to produce findings under --only / --ignore? */
function ruleEnabled(ruleId: string, opts: AnalyzeOptions): boolean {
  if (opts.ignore?.includes(ruleId) === true) return false;
  if (opts.only !== undefined && opts.only.length > 0) return opts.only.includes(ruleId);
  return true;
}

function analyzeOneSet(set: ContextSet, opts: AnalyzeOptions): SetResult {
  // Budget assertions are model-relative (Decision 5): ref-token counts and
  // Claude counts diverge ~30% across tokenizer generations, so a budget
  // with no model named is a config error, not a warning.
  if (set.budget?.residentTokens !== undefined && set.model === undefined) {
    throw new ChaffError(
      "BUDGET_MODEL_MISSING",
      `set "${set.id}" asserts a resident-token budget but names no model — add "model" to the set or pass --model`
    );
  }

  const notAnalyzed: { path: string; reason: string }[] = [];
  const entryProfiles: EntryProfile[] = [];
  const allFindings: Finding[] = [];
  const computations: EntryComputation[] = [];

  let residentTokens = 0;
  let residentFiles = 0;
  let onDemandTokens = 0;
  let onDemandFiles = 0;
  let droppedTokens = 0;
  let externalTokens = 0;
  let externalFiles = 0;
  let descriptionTokens = 0;
  let descriptionCount = 0;

  for (const entry of set.entries) {
    let computation: EntryComputation;
    if (entry.kind === "tool-defs") {
      computation = analyzeToolDefsEntry(entry, opts, notAnalyzed);
    } else {
      const doc = parseMarkdown(entry.text);
      const frontmatterProblem = validateFrontmatter(doc);
      if (frontmatterProblem !== null) {
        // SPEC §9: unparseable frontmatter → excluded from the score
        // denominator, listed under "not analyzed" with the reason.
        notAnalyzed.push({ path: entry.path, reason: frontmatterProblem });
        continue;
      }
      computation = analyzeEntry(entry, doc, opts);
    }
    computations.push(computation);
    allFindings.push(...computation.findings);

    if (entry.external === true) {
      externalTokens += computation.tokens;
      externalFiles += 1;
    } else if (entry.load === "resident") {
      residentTokens += computation.tokens;
      residentFiles += 1;
    } else {
      onDemandTokens += computation.tokens;
      onDemandFiles += 1;
    }
    if (entry.external !== true && computation.descriptionTokens > 0) {
      // The frontmatter description is the resident part of a skill/subagent
      // (Decision 1) — counted resident even though the body is on-demand.
      descriptionTokens += computation.descriptionTokens;
      descriptionCount += 1;
    }
    droppedTokens += computation.droppedTokens;
    entryProfiles.push({
      path: entry.path,
      kind: entry.kind,
      load: entry.load,
      origin: entry.origin,
      tokens: computation.tokens,
      droppedTokens: computation.droppedTokens,
      descriptionTokens: computation.descriptionTokens,
      commentTokens: computation.commentTokens,
      lines: computation.lines,
      external: entry.external === true,
      ...(entry.importedBy !== undefined ? { importedBy: entry.importedBy } : {}),
    });
  }

  residentTokens += descriptionTokens;

  // Deterministic order: file, then position, then rule id (ordinal compare).
  allFindings.sort(
    (a, b) =>
      compareStrings(a.file, b.file) ||
      a.span.byteStart - b.span.byteStart ||
      compareStrings(a.ruleId, b.ruleId)
  );

  const chaffTokens = computeSpanTokens(computations, "enforced");
  const unverifiedTokens = computeSpanTokens(computations, "heuristic");
  const chaffPct =
    residentTokens === 0 ? 0 : Math.round((chaffTokens / residentTokens) * 1000) / 10;

  return {
    id: set.id,
    profile: {
      tokenizer: REF_TOKENIZER,
      resident: { tokens: residentTokens, files: residentFiles },
      onDemand: { tokens: onDemandTokens, files: onDemandFiles },
      dropped: { tokens: droppedTokens },
      external: { tokens: externalTokens, files: externalFiles },
      descriptions: { tokens: descriptionTokens, count: descriptionCount },
      entries: entryProfiles,
    },
    findings: allFindings,
    score: { residentTokens, chaffTokens, chaffPct, unverifiedTokens },
    notAnalyzed,
  };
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

function countLines(text: string): number {
  if (text.length === 0) return 0;
  const parts = text.split("\n");
  return parts.at(-1) === "" ? parts.length - 1 : parts.length;
}

/**
 * Tool-defs entries are opaque JSON text for accounting purposes: every
 * byte is sent with the request, nothing is stripped. Shape sniffing and
 * the tool rules run over the parsed JSON (M3, SPEC §3/§6).
 */
function analyzeToolDefsEntry(
  entry: Entry,
  opts: AnalyzeOptions,
  notAnalyzed: { path: string; reason: string }[]
): EntryComputation {
  const computation: EntryComputation = {
    entry,
    doc: null,
    lineStarts: buildLineIndex(entry.text),
    tokens: countRefTokens(entry.text),
    droppedTokens: 0,
    descriptionTokens: 0,
    commentTokens: 0,
    lines: countLines(entry.text),
    residentRanges: [{ start: 0, end: entry.text.length }],
    findings: [],
  };
  runToolDefRules(computation, opts, notAnalyzed);
  return computation;
}

function analyzeEntry(entry: Entry, doc: ParsedDoc, opts: AnalyzeOptions): EntryComputation {
  const lineStarts = buildLineIndex(entry.text);
  const findings: Finding[] = [];

  let tokens: number;
  let dropped = 0;
  let residentRanges: CharRange[];
  let descriptionTokens = 0;

  const commentTokens = doc.blockHtmlComments.reduce(
    (sum, r) => sum + countRefTokens(entry.text.slice(r.start, r.end)),
    0
  );

  if (entry.kind === "memory-index") {
    // SPEC §2 Decision 2: frontmatter/HTML comments are stripped before the
    // read-limit measurement; content past the cut is dropped, not resident.
    const cut = computeMemoryCut(entry.text, doc);
    tokens = countRefTokens(cut.kept);
    dropped = countRefTokens(cut.dropped);
    residentRanges = clipRanges(cut.stripped.segments, cut.cutOriginalOffset);
    if (cut.dropped.length > 0 && cut.reason !== null && ruleEnabled("memory.index-over-read-limit", opts)) {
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
  } else if (entry.kind === "skill" || entry.kind === "subagent") {
    // Decision 1: the body loads on demand; the frontmatter `description`
    // is the resident part. Body tokens exclude the frontmatter block
    // (metadata, not injected content) and stripped HTML comments.
    const remove: CharRange[] = [...doc.blockHtmlComments];
    if (doc.frontmatter) remove.push(doc.frontmatter.range);
    const stripped = stripRanges(entry.text, remove);
    tokens = countRefTokens(stripped.text);
    residentRanges = stripped.segments;
    descriptionTokens = countRefTokens(extractDescription(doc));
  } else {
    // SPEC §2 Decision 2: block-level HTML comments are stripped before
    // injection, so they are excluded from resident counts.
    const stripped = stripRanges(entry.text, doc.blockHtmlComments);
    tokens = countRefTokens(stripped.text);
    residentRanges = stripped.segments;
  }

  for (const ref of entry.imports ?? []) {
    const refTokens = {
      count: countRefTokens(entry.text.slice(ref.charStart, ref.charEnd)),
      tokenizer: REF_TOKENIZER,
    };
    if (!ref.exists && ruleEnabled("import.broken-target", opts)) {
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
        tokens: refTokens,
        fix: buildImportRemovalFix(entry, ref.charStart, ref.charEnd, lineStarts),
      });
    }
  }

  return {
    entry,
    doc,
    lineStarts,
    tokens,
    droppedTokens: dropped,
    descriptionTokens,
    commentTokens,
    lines: countLines(entry.text),
    residentRanges,
    findings,
  };
}

/** Frontmatter `description` value of a skill/subagent, "" when absent. */
export function extractDescription(doc: ParsedDoc): string {
  if (doc.frontmatter === null) return "";
  try {
    const parsed: unknown = parseYaml(doc.frontmatter.value);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const desc = (parsed as Record<string, unknown>).description;
      if (typeof desc === "string") return desc;
    }
  } catch {
    // invalid YAML is handled by validateFrontmatter before this runs
  }
  return "";
}

/**
 * Mechanical --fix recipe for a dead import (SPEC §5): span-local removal.
 * If deleting the token leaves the line whitespace-only, the fix removes
 * the whole line (including its newline); otherwise just the token. Never
 * a prose rewrite.
 */
export function buildImportRemovalFix(
  entry: Entry,
  charStart: number,
  charEnd: number,
  lineStarts: readonly number[]
): Finding["fix"] {
  const text = entry.text;
  let lineStart = 0;
  for (const s of lineStarts) {
    if (s <= charStart) lineStart = s;
    else break;
  }
  let lineEnd = text.indexOf("\n", charEnd);
  lineEnd = lineEnd === -1 ? text.length : lineEnd + 1;
  const lineWithoutToken = text.slice(lineStart, charStart) + text.slice(charEnd, lineEnd);
  const removesLine = lineWithoutToken.trim().length === 0;
  const [start, end] = removesLine ? [lineStart, lineEnd] : [charStart, charEnd];
  return {
    mechanical: true,
    description: removesLine ? "remove the dead import line" : "remove the dead import token",
    patch: "",
    span: makeSpan(text, lineStarts, start, end),
  };
}

/**
 * SPEC §7 Decision 6: resident tokens under finding spans of the given
 * tier, deduplicated. Overlapping spans are merged so two rules cannot
 * double-count one byte; on-demand, dropped, and external tokens are
 * excluded (the intersection with the entry's resident ranges enforces
 * the dropped part). tier "enforced" is the chaff numerator; tier
 * "heuristic" is the UNVERIFIED line, computed independently.
 */
function computeSpanTokens(
  computations: readonly EntryComputation[],
  tier: "enforced" | "heuristic"
): number {
  let total = 0;
  for (const c of computations) {
    if (c.entry.load !== "resident" || c.entry.external === true) continue;
    const spans: CharRange[] = [];
    for (const f of c.findings) {
      if (f.tier !== tier) continue;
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

/** Recover the char range of a finding from its span byte offsets. */
function findingCharRange(c: EntryComputation, f: Finding): CharRange | null {
  // Spans were built from char offsets over the same normalized text, so
  // reverse-map deterministically rather than threading rule-specific state.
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

/**
 * Tool-def shape sniffing + rules land at M3 (SPEC §3/§6). At M2 a
 * tool-defs entry is accounted but produces no findings; unrecognized
 * shapes are reported once the sniffer exists.
 */
function runToolDefRules(
  computation: EntryComputation,
  opts: AnalyzeOptions,
  notAnalyzed: { path: string; reason: string }[]
): void {
  void computation;
  void opts;
  void notAnalyzed;
}
