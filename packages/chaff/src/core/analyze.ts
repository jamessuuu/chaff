/**
 * The engine (SPEC §4/§5): `analyze(set, opts): Result` — pure, sync,
 * isomorphic. Consumes a fully-materialized ContextSet, returns a
 * schema-validated Result. No global state, no config discovery, no I/O.
 */
import { parse as parseYaml } from "yaml";

import { ChaffError } from "./errors.js";
import { computeMemoryCut, MEMORY_LINE_LIMIT } from "./memory.js";
import { buildLineIndex, charOffsetAtByte, makeSpan } from "./normalize.js";
import { parseMarkdown, type CharRange, type ParsedDoc } from "./parse.js";
import { extractSections, maskText } from "./prose.js";
import {
  FrontmatterSchema,
  ResultSchema,
  type EntryProfile,
  type Finding,
  type Result,
  type SetResult,
} from "./result.js";
import {
  checkCacheVolatile,
  checkEnumerationMismatch,
  checkNarrativeSections,
  checkSkillDescription,
  checkStaleDates,
  checkToolDrift,
  checkVersionPins,
  mkFinding,
  type EntryRuleContext,
} from "./rules/checks.js";
import { checkDuplication } from "./rules/duplication.js";
import { RULESET_VERSION } from "./rules/registry.js";
import { stripRanges } from "./strip.js";
import { sniffToolDefs } from "./tooldefs.js";
import { countRefTokens, REF_TOKENIZER } from "./tokens.js";
import type { ContextSet, Entry } from "./types.js";
import { CHAFF_VERSION } from "./version.js";

export interface AnalyzeOptions {
  /**
   * ISO date (YYYY-MM-DD) pinning date-relative behavior AND `analyzedAt`
   * (as <today>T00:00:00.000Z). Required for byte-identical output across
   * runs (SPEC §11 determinism eval); without it the system clock is used
   * for analyzedAt and date-relative rules are skipped.
   */
  today?: string;
  /** Run only these rule ids (CLI --only). Validated by the CLI. */
  only?: readonly string[];
  /** Suppress these rule ids (config.ignore ∪ CLI --ignore). */
  ignore?: readonly string[];
}

export interface EntryComputation {
  entry: Entry;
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

/** Kinds whose masked prose the general heuristics scan (resident only). */
const PROSE_HEURISTIC_KINDS = new Set(["claude-md", "agents-md", "rule-md", "system-prompt"]);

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
  const computations: EntryComputation[] = [];
  const heuristicContexts: EntryRuleContext[] = [];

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
      const outcome = analyzeToolDefsEntry(entry);
      if (outcome.skipped !== null) {
        // SPEC §9: unrecognized JSON is skipped with the sniffer's reason
        // printed — never guessed, excluded from the score denominator.
        notAnalyzed.push({ path: entry.path, reason: outcome.skipped });
        continue;
      }
      computation = outcome.computation;
    } else {
      const doc = parseMarkdown(entry.text);
      const frontmatterProblem = validateFrontmatter(doc);
      if (frontmatterProblem !== null) {
        // SPEC §9: unparseable frontmatter → excluded from the score
        // denominator, listed under "not analyzed" with the reason.
        notAnalyzed.push({ path: entry.path, reason: frontmatterProblem });
        continue;
      }
      const { computation: c, ctx } = analyzeMarkdownEntry(entry, doc, opts);
      computation = c;
      if (ctx !== null) heuristicContexts.push(ctx);
    }
    computations.push(computation);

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

  // Set-level rules: duplication across co-loading resident prose, then the
  // budget assertion over the final resident total.
  const duplicationFindings = checkDuplication(heuristicContexts);
  attachToComputations(duplicationFindings, computations);

  if (set.budget?.residentTokens !== undefined && residentTokens > set.budget.residentTokens) {
    const budgetFinding = buildBudgetFinding(set, computations, residentTokens, set.budget.residentTokens);
    if (budgetFinding !== null) attachToComputations([budgetFinding], computations);
  }

  // --only / --ignore filtering happens centrally, BEFORE scoring, so a
  // suppressed rule contributes nothing to chaff% or UNVERIFIED.
  for (const c of computations) {
    c.findings = c.findings.filter((f) => ruleEnabled(f.ruleId, opts));
  }

  const allFindings = computations.flatMap((c) => c.findings);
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

/** Route set-level findings to their entry's computation (for span-token accounting). */
function attachToComputations(findings: readonly Finding[], computations: EntryComputation[]): void {
  for (const f of findings) {
    const c = computations.find((x) => x.entry.path === f.file);
    if (c !== undefined) c.findings.push(f);
  }
}

function buildBudgetFinding(
  set: ContextSet,
  computations: readonly EntryComputation[],
  residentTokens: number,
  budget: number
): Finding | null {
  // Anchor on the largest resident contributor — the file whose diet moves
  // the number most. Ties break lexicographically (determinism).
  const residents = computations.filter(
    (c) => c.entry.load === "resident" && c.entry.external !== true
  );
  const anchor = [...residents].sort(
    (a, b) => b.tokens - a.tokens || compareStrings(a.entry.path, b.entry.path)
  )[0];
  if (anchor === undefined) return null;
  const lineStarts = buildLineIndex(anchor.entry.text);
  const over = residentTokens - budget;
  return mkFinding(
    "budget.resident-exceeded",
    anchor.entry,
    makeSpan(anchor.entry.text, lineStarts, 0, anchor.entry.text.length),
    `set "${set.id}": resident total ${String(residentTokens)} ref tok (${REF_TOKENIZER}) exceeds the ${String(budget)}-token budget for ${set.model ?? "?"} by ${String(over)} — largest resident contributor anchored here`,
    over
  );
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
 * byte is sent with the request, nothing is stripped. The shape sniffer
 * (SPEC §3) decides whether the tool rules can run; unrecognized shapes
 * are skipped with the reason.
 */
function analyzeToolDefsEntry(
  entry: Entry
): { computation: EntryComputation; skipped: null } | { computation: null; skipped: string } {
  const sniffed = sniffToolDefs(entry.text);
  if (sniffed.shape === "invalid-json" || sniffed.shape === "unrecognized") {
    return { computation: null, skipped: sniffed.reason };
  }
  const lineStarts = buildLineIndex(entry.text);
  const findings =
    sniffed.shape === "mcp-servers" ? [] : checkToolDrift(entry, lineStarts, sniffed.tools);
  return {
    computation: {
      entry,
      tokens: countRefTokens(entry.text),
      droppedTokens: 0,
      descriptionTokens: 0,
      commentTokens: 0,
      lines: countLines(entry.text),
      residentRanges: [{ start: 0, end: entry.text.length }],
      findings,
    },
    skipped: null,
  };
}

function analyzeMarkdownEntry(
  entry: Entry,
  doc: ParsedDoc,
  opts: AnalyzeOptions
): { computation: EntryComputation; ctx: EntryRuleContext | null } {
  const lineStarts = buildLineIndex(entry.text);
  const findings: Finding[] = [];

  let tokens: number;
  let dropped = 0;
  let residentRanges: CharRange[];
  let entryDescriptionTokens = 0;

  const commentTokens = doc.blockHtmlComments.reduce(
    (sum, r) => sum + countRefTokens(entry.text.slice(r.start, r.end)),
    0
  );

  const ctx: EntryRuleContext = {
    entry,
    doc,
    lineStarts,
    prose: maskText(entry.text, doc.importMask),
    sections: extractSections(entry.text, doc),
    today: opts.today,
  };

  if (entry.kind === "memory-index") {
    // SPEC §2 Decision 2: frontmatter/HTML comments are stripped before the
    // read-limit measurement; content past the cut is dropped, not resident.
    const cut = computeMemoryCut(entry.text, doc);
    tokens = countRefTokens(cut.kept);
    dropped = countRefTokens(cut.dropped);
    residentRanges = clipRanges(cut.stripped.segments, cut.cutOriginalOffset);
    if (cut.dropped.length > 0 && cut.reason !== null) {
      const limitHit =
        cut.reason === "lines" ? `${String(MEMORY_LINE_LIMIT)}-line limit` : "25 KB limit";
      findings.push(
        mkFinding(
          "memory.index-over-read-limit",
          entry,
          makeSpan(entry.text, lineStarts, cut.cutOriginalOffset, entry.text.length),
          `content past the documented read limit (${limitHit} hit first) is dropped on load — ${String(dropped)} ref tok (${REF_TOKENIZER}) never reach the model`,
          dropped
        )
      );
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
    const description = extractDescription(doc);
    entryDescriptionTokens = countRefTokens(description);
    findings.push(...checkSkillDescription(ctx, description));
  } else {
    // SPEC §2 Decision 2: block-level HTML comments are stripped before
    // injection, so they are excluded from resident counts.
    const stripped = stripRanges(entry.text, doc.blockHtmlComments);
    tokens = countRefTokens(stripped.text);
    residentRanges = stripped.segments;
  }

  for (const ref of entry.imports ?? []) {
    const refTokens = countRefTokens(entry.text.slice(ref.charStart, ref.charEnd));
    if (!ref.exists) {
      findings.push(
        mkFinding(
          "import.broken-target",
          entry,
          ref.span,
          `${ref.raw} — import target not found: ${ref.resolved}`,
          refTokens,
          buildImportRemovalFix(entry, ref.charStart, ref.charEnd, lineStarts)
        )
      );
    } else if (ref.cycle) {
      findings.push(
        mkFinding(
          "import.cycle",
          entry,
          ref.span,
          `${ref.raw} — import cycle back to ${ref.resolved}; broken at first repeat, each file counted once`,
          refTokens,
          buildImportRemovalFix(entry, ref.charStart, ref.charEnd, lineStarts)
        )
      );
    } else if (ref.depthExceeded) {
      findings.push(
        mkFinding(
          "import.depth-exceeded",
          entry,
          ref.span,
          `${ref.raw} — more than four hops from the declared file (documented maximum); ${ref.resolved} silently never loads`,
          refTokens
        )
      );
    }
  }

  // General prose heuristics: resident, non-external instruction prose.
  const heuristicEligible =
    entry.load === "resident" &&
    entry.external !== true &&
    PROSE_HEURISTIC_KINDS.has(entry.kind);
  if (heuristicEligible) {
    findings.push(...checkStaleDates(ctx));
    findings.push(...checkVersionPins(ctx));
    findings.push(...checkEnumerationMismatch(ctx));
    findings.push(...checkCacheVolatile(ctx));
    findings.push(...checkNarrativeSections(ctx));
  }

  return {
    computation: {
      entry,
      tokens,
      droppedTokens: dropped,
      descriptionTokens: entryDescriptionTokens,
      commentTokens,
      lines: countLines(entry.text),
      residentRanges,
      findings,
    },
    ctx: heuristicEligible ? ctx : null,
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
 * Mechanical --fix recipe for a dead or cyclic import (SPEC §5): span-local
 * removal. If deleting the token leaves the line whitespace-only, the fix
 * removes the whole line (including its newline); otherwise just the token.
 * Never a prose rewrite.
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
 * Rule ids excluded from span-token accounting: SET-LEVEL AGGREGATE
 * assertions, not "here is a removable span" claims. `budget.resident-
 * exceeded` anchors its finding on the largest resident contributor purely
 * for reporting (buildBudgetFinding) — the whole anchor file is not the
 * "chaff", the aggregate overage is (already reported honestly in that
 * finding's `tokens.count`). Counting the anchor span here would let one
 * set-level fact claim the entire file as removable, inflating chaff% to
 * ~100% regardless of the actual overage — exactly what SPEC §7 Decision 6
 * ("no rule may claim a span larger than the text it identifies") forbids.
 * The finding itself is still reported and still drives exit code 3
 * (analyzeOneSet), independent of this exclusion.
 */
const SPAN_TOKEN_EXCLUDED_RULE_IDS = new Set(["budget.resident-exceeded"]);

/**
 * SPEC §7 Decision 6: resident tokens under finding spans of the given
 * tier, deduplicated. Overlapping spans are merged so two rules cannot
 * double-count one byte; on-demand, dropped, and external tokens are
 * excluded (the intersection with the entry's resident ranges enforces
 * the dropped part). tier "enforced" is the chaff numerator; tier
 * "heuristic" is the UNVERIFIED line, computed independently. Set-level
 * aggregate rules (SPAN_TOKEN_EXCLUDED_RULE_IDS) never contribute here.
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
      if (SPAN_TOKEN_EXCLUDED_RULE_IDS.has(f.ruleId)) continue;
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
  const start = charOffsetAtByte(text, f.span.byteStart);
  const end = charOffsetAtByte(text, f.span.byteEnd);
  if (start === null || end === null) return null;
  return { start, end };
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
