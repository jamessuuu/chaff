/**
 * Entry-level rule checks (SPEC §6). Every check is a pure function over a
 * materialized entry + parsed facts, returning findings with byte-accurate
 * spans into the normalized text.
 *
 * Heuristics (tier "heuristic", evidence "unmeasured") scan MASKED prose —
 * nothing inside code spans, fences, frontmatter, or block HTML comments
 * counts. Matching contracts are documented per rule and pinned by the
 * golden set; false negatives are deliberately preferred over false
 * positives (SPEC §12).
 */
import { makeSpan } from "../normalize.js";
import type { ParsedDoc } from "../parse.js";
import type { Finding, Span } from "../result.js";
import { countRefTokens, REF_TOKENIZER } from "../tokens.js";
import type { Entry } from "../types.js";
import { splitSentences, words, type Section } from "../prose.js";
import type { NormalizedTool } from "../tooldefs.js";
import { getRule } from "./registry.js";

export interface EntryRuleContext {
  entry: Entry;
  doc: ParsedDoc;
  lineStarts: readonly number[];
  /** Masked prose: code/fences/frontmatter/comments blanked, offsets preserved. */
  prose: string;
  sections: Section[];
  /** Pinned ISO date; date-relative rules are skipped when absent. */
  today: string | undefined;
}

export function mkFinding(
  ruleId: string,
  entry: Entry,
  span: Span,
  message: string,
  tokenCount: number,
  fix?: Finding["fix"]
): Finding {
  const rule = getRule(ruleId);
  return {
    ruleId: rule.id,
    tier: rule.tier,
    evidence: rule.evidence,
    severity: rule.severity,
    message,
    file: entry.path,
    span,
    load: entry.load,
    tokens: { count: tokenCount, tokenizer: REF_TOKENIZER },
    ...(fix !== undefined ? { fix } : {}),
  };
}

function spanOf(ctx: EntryRuleContext, start: number, end: number): Span {
  return makeSpan(ctx.entry.text, ctx.lineStarts, start, end);
}

function sliceTokens(ctx: EntryRuleContext, start: number, end: number): number {
  return countRefTokens(ctx.entry.text.slice(start, end));
}

// ---------------------------------------------------------------------------
// stale.date-reference — ISO dates older than STALE_AFTER_DAYS vs --today
// ---------------------------------------------------------------------------

export const STALE_AFTER_DAYS = 180;

const ISO_DATE_RE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

function utcDate(y: number, m: number, d: number): number | null {
  const t = Date.UTC(y, m - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null; // overflowed (e.g. 2026-13-40) — not a date
  }
  return t;
}

export function checkStaleDates(ctx: EntryRuleContext): Finding[] {
  if (ctx.today === undefined) return [];
  const [ty, tm, td] = ctx.today.split("-").map(Number) as [number, number, number];
  const todayMs = utcDate(ty, tm, td);
  if (todayMs === null) return [];

  const findings: Finding[] = [];
  for (const match of ctx.prose.matchAll(ISO_DATE_RE)) {
    const raw = match[0];
    // NaN propagates through utcDate to null, so missing groups are inert.
    const dateMs = utcDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (dateMs === null) continue;
    const ageDays = Math.floor((todayMs - dateMs) / 86_400_000);
    if (ageDays <= STALE_AFTER_DAYS) continue;
    const start = match.index;
    const end = start + raw.length;
    findings.push(
      mkFinding(
        "stale.date-reference",
        ctx.entry,
        spanOf(ctx, start, end),
        `dated reference "${raw}" is ${String(ageDays)} days old (staleAfterDays ${String(STALE_AFTER_DAYS)}, today ${ctx.today}) — verify it is still true, then refresh or delete the date`,
        sliceTokens(ctx, start, end)
      )
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------
// stale.version-pin — vN.N.N(.N) build/version strings in prose
// ---------------------------------------------------------------------------

const VERSION_PIN_RE = /\bv?\d+\.\d+\.\d+(?:\.\d+)?\b/g;

export function checkVersionPins(ctx: EntryRuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const match of ctx.prose.matchAll(VERSION_PIN_RE)) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    findings.push(
      mkFinding(
        "stale.version-pin",
        ctx.entry,
        spanOf(ctx, start, end),
        `pinned version "${raw}" in prose — build/version pins go stale silently; state the behavior or move the pin into tool-owned config`,
        sliceTokens(ctx, start, end)
      )
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------
// count.enumeration-mismatch — "three worlds:" followed by a 4-item list
// ---------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

/** Plural nouns that are actually verbs/stopwords — never a counted noun. */
const COUNT_NOUN_STOPLIST = new Set(["is", "as", "its", "this", "has", "was", "does", "plus"]);

const COUNT_PHRASE_RE =
  /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d{1,2})\s+([a-z][a-z-]*s)\b/gi;

export function checkEnumerationMismatch(ctx: EntryRuleContext): Finding[] {
  const findings: Finding[] = [];
  const children = ctx.doc.root.children;
  for (const [i, node] of children.entries()) {
    if (node.type !== "list") continue;
    const prev = children[i - 1];
    if (prev === undefined || (prev.type !== "paragraph" && prev.type !== "heading")) continue;
    const prevStart = prev.position?.start.offset;
    const prevEnd = prev.position?.end.offset;
    if (prevStart === undefined || prevEnd === undefined) continue;

    // Only the LAST sentence of the preceding block may announce the count —
    // an earlier sentence's number is not about this list.
    const blockText = ctx.entry.text.slice(prevStart, prevEnd);
    const sentences = blockText.split(/(?<=[.!?])\s+/);
    const lastSentence = sentences.at(-1) ?? blockText;
    const lastOffset = prevStart + blockText.length - lastSentence.length;

    let last: { raw: string; value: number; noun: string; start: number } | null = null;
    for (const match of lastSentence.matchAll(COUNT_PHRASE_RE)) {
      const numToken = (match[1] ?? "").toLowerCase();
      const noun = (match[2] ?? "").toLowerCase();
      if (COUNT_NOUN_STOPLIST.has(noun)) continue;
      const value = NUMBER_WORDS[numToken] ?? Number(numToken);
      if (!Number.isInteger(value) || value < 2 || value > 30) continue;
      last = { raw: match[0], value, noun, start: lastOffset + match.index };
    }
    if (last === null) continue;

    const itemCount = node.children.length;
    if (itemCount === last.value) continue;
    const start = last.start;
    const end = start + last.raw.length;
    findings.push(
      mkFinding(
        "count.enumeration-mismatch",
        ctx.entry,
        spanOf(ctx, start, end),
        `prose says "${last.raw}" but the list that follows has ${String(itemCount)} item${itemCount === 1 ? "" : "s"} — the list changed and the sentence did not`,
        sliceTokens(ctx, start, end)
      )
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------
// cache.volatile-before-static — volatile block ahead of the static bulk
// ---------------------------------------------------------------------------

const VOLATILE_MIN_FILE_CHARS = 2000;
const VOLATILE_HEAD_FRACTION = 0.25;
const VOLATILE_MARKER_MIN = 2;

export function checkCacheVolatile(ctx: EntryRuleContext): Finding[] {
  const text = ctx.entry.text;
  if (text.length < VOLATILE_MIN_FILE_CHARS) return [];
  for (const section of ctx.sections) {
    if (section.range.start > text.length * VOLATILE_HEAD_FRACTION) break;
    const prose = ctx.prose.slice(section.range.start, section.range.end);
    const markers =
      (prose.match(ISO_DATE_RE) ?? []).length + (prose.match(VERSION_PIN_RE) ?? []).length;
    if (markers < VOLATILE_MARKER_MIN) continue;
    const label = section.heading === "" ? "the preamble" : `section "${section.heading}"`;
    const pctBelow = Math.round(((text.length - section.range.end) / text.length) * 100);
    return [
      mkFinding(
        "cache.volatile-before-static",
        ctx.entry,
        spanOf(ctx, section.range.start, section.range.end),
        `${label} carries ${String(markers)} volatile markers (dates/version pins) ahead of the static bulk — every edit here invalidates the prefix cache for the ~${String(pctBelow)}% of the file below it (cache reads bill at ~0.1×)`,
        sliceTokens(ctx, section.range.start, section.range.end)
      ),
    ];
  }
  return [];
}

// ---------------------------------------------------------------------------
// skill.description-not-routing-shaped — no trigger condition in the one
// resident part of a skill/subagent
// ---------------------------------------------------------------------------

const ROUTING_MARKER_RE = /\b(use|when|whenever|before|after|trigger|invoke|load)\b/i;

export function checkSkillDescription(ctx: EntryRuleContext, description: string): Finding[] {
  const fm = ctx.doc.frontmatter;
  if (fm === null) {
    return [
      mkFinding(
        "skill.description-not-routing-shaped",
        ctx.entry,
        spanOf(ctx, 0, Math.min(ctx.entry.text.length, 1)),
        "no frontmatter description — the description is the only resident part of a skill, and this one gives the router nothing to match on",
        0
      ),
    ];
  }
  if (description !== "" && ROUTING_MARKER_RE.test(description)) return [];

  // Span: the `description:` line inside the frontmatter block when present,
  // otherwise the frontmatter block itself.
  const valueOffsetInFm = fm.value.search(/^description:/m);
  const fmContentStart = ctx.entry.text.indexOf("\n", fm.range.start) + 1;
  let start = fm.range.start;
  let end = fm.range.end;
  if (valueOffsetInFm !== -1) {
    start = fmContentStart + valueOffsetInFm;
    const lineEnd = ctx.entry.text.indexOf("\n", start);
    end = lineEnd === -1 ? ctx.entry.text.length : lineEnd;
  }
  const message =
    description === ""
      ? "no frontmatter description — the description is the only resident part of a skill, and this one gives the router nothing to match on"
      : "description states no trigger condition (none of: use / when / whenever / before / after / trigger / invoke / load) — the router has nothing to match on";
  return [
    mkFinding(
      "skill.description-not-routing-shaped",
      ctx.entry,
      spanOf(ctx, start, end),
      message,
      sliceTokens(ctx, start, end)
    ),
  ];
}

// ---------------------------------------------------------------------------
// structure.narrative-section — a resident section with zero imperatives
// ---------------------------------------------------------------------------

const NARRATIVE_MIN_WORDS = 40;
const NARRATIVE_MIN_SENTENCES = 3;

const IMPERATIVE_FIRST_WORDS = new Set([
  "use", "run", "read", "write", "keep", "add", "remove", "check", "ensure",
  "make", "treat", "stop", "ask", "follow", "put", "set", "include",
  "exclude", "report", "return", "skip", "load", "invoke", "prefer",
  "avoid", "do", "don't", "never", "always", "note", "see", "call", "pass",
  "test", "verify", "commit", "deploy", "update", "delete", "create",
  "open", "close", "start", "finish", "route", "split", "name", "print",
  "count", "mark", "review", "move", "declare", "state", "cite", "pin",
]);

const IMPERATIVE_ANYWHERE_RE = /\b(must|should|never|always|do not|don't)\b/i;

function isImperative(sentence: string): boolean {
  if (IMPERATIVE_ANYWHERE_RE.test(sentence)) return true;
  const first = /[a-z']+/i.exec(sentence)?.[0]?.toLowerCase();
  return first !== undefined && IMPERATIVE_FIRST_WORDS.has(first);
}

export function checkNarrativeSections(ctx: EntryRuleContext): Finding[] {
  const findings: Finding[] = [];
  for (const section of ctx.sections) {
    const prose = ctx.prose.slice(section.contentRange.start, section.contentRange.end);
    if (words(prose).length < NARRATIVE_MIN_WORDS) continue;
    const sentences = splitSentences(prose);
    if (sentences.length < NARRATIVE_MIN_SENTENCES) continue;
    if (sentences.some(isImperative)) continue;
    const label = section.heading === "" ? "the preamble" : `section "${section.heading}"`;
    findings.push(
      mkFinding(
        "structure.narrative-section",
        ctx.entry,
        spanOf(ctx, section.range.start, section.range.end),
        `${label} has ${String(sentences.length)} sentences and zero imperatives — narrative that costs resident tokens without directing behavior`,
        sliceTokens(ctx, section.range.start, section.range.end)
      )
    );
  }
  return findings;
}

// ---------------------------------------------------------------------------
// tool.schema-description-drift — description and inputSchema disagree
// ---------------------------------------------------------------------------

const BACKTICK_IDENT_RE = /`([A-Za-z_][A-Za-z0-9_]*)`/g;

const DRIFT_STOPLIST = new Set([
  "true", "false", "null", "undefined", "none", "auto", "default",
  "string", "number", "boolean", "object", "array", "integer", "json", "yaml",
]);

/** snake_case or camelCase — a multi-word identifier, the param-shaped kind. */
function isMultiWordIdentifier(token: string): boolean {
  return token.includes("_") || /[a-z][A-Z]/.test(token);
}

/**
 * Forward-drift cue contract (fix for the false positive a review caught: a
 * backtick-quoted multi-word identifier used as a PROSE REFERENCE — "this
 * tool follows the `dry_run` and `max_retries` conventions used elsewhere"
 * — is not a claim that THIS tool's schema has that parameter, and must not
 * be flagged as drift). A token only counts as documented-as-a-parameter
 * when a cue sits immediately before or after it in the description: a verb
 * that takes a parameter ("pass/set/provide/specify/supply/use/accepts/
 * takes/requires/needs `X`"), or a parameter noun / required-optional
 * marker right after it ("the `X` parameter/argument/field/option/flag",
 * "`X` (required)", "`X` is required"). Anything else is a false negative
 * by design (SPEC §12: prefer missing a real drift over failing CI on a
 * legitimate description).
 */
const PARAM_CUE_WINDOW = 40;
const PARAM_CUE_BEFORE_RE =
  /\b(?:pass|set|provide|specify|supply|use|accepts?|takes?|requires?|needs?)\s+(?:the\s+)?$/i;
const PARAM_CUE_AFTER_RE =
  /^\s*(?:\(required\)|\(optional\)|is\s+(?:required|optional)\b|(?:the\s+)?(?:parameter|argument|field|option|flag|param)\b)/i;

function hasParamCue(description: string, matchStart: number, matchLength: number): boolean {
  const before = description.slice(Math.max(0, matchStart - PARAM_CUE_WINDOW), matchStart);
  if (PARAM_CUE_BEFORE_RE.test(before)) return true;
  const after = description.slice(matchStart + matchLength, matchStart + matchLength + PARAM_CUE_WINDOW);
  return PARAM_CUE_AFTER_RE.test(after);
}

export function checkToolDrift(
  entry: Entry,
  lineStarts: readonly number[],
  tools: readonly NormalizedTool[]
): Finding[] {
  const findings: Finding[] = [];
  const allToolNames = new Set(tools.map((t) => t.name));

  for (const tool of tools) {
    if (tool.description === "") continue;
    const props = new Set(tool.properties);
    const enums = new Set(tool.enumValues);
    const span =
      tool.nameRange !== null
        ? makeSpan(entry.text, lineStarts, tool.nameRange.start, tool.nameRange.end)
        : makeSpan(entry.text, lineStarts, 0, Math.min(1, entry.text.length));
    const spanTokens =
      tool.nameRange !== null
        ? countRefTokens(entry.text.slice(tool.nameRange.start, tool.nameRange.end))
        : 0;

    const documented = new Set<string>();
    const cuedForward = new Set<string>();
    for (const match of tool.description.matchAll(BACKTICK_IDENT_RE)) {
      const token = match[1] ?? "";
      if (DRIFT_STOPLIST.has(token.toLowerCase())) continue;
      if (allToolNames.has(token)) continue;
      if (enums.has(token)) continue;
      documented.add(token);
      if (hasParamCue(tool.description, match.index, match[0].length)) {
        cuedForward.add(token);
      }
    }

    // Forward drift: a documented multi-word identifier the schema lacks,
    // presented with an explicit cue as THIS tool's own parameter (not any
    // qualifying backtick token — see hasParamCue above). Single-word
    // tokens are skipped by contract (false negatives preferred over
    // flagging backticked prose values — SPEC §12).
    if (props.size > 0) {
      for (const token of [...documented].sort()) {
        if (props.has(token)) continue;
        if (!isMultiWordIdentifier(token)) continue;
        if (!cuedForward.has(token)) continue;
        findings.push(
          mkFinding(
            "tool.schema-description-drift",
            entry,
            span,
            `tool "${tool.name}": param \`${token}\` is documented in the description but absent from the input schema — the model is being taught an argument that will be rejected`,
            spanTokens
          )
        );
      }
    }

    // Reverse drift: the description documents at least one real property
    // (the author's convention is established) but a REQUIRED property
    // never appears in it at all.
    const documentsAnyProp = [...documented].some((t) => props.has(t));
    if (documentsAnyProp) {
      for (const req of [...tool.required].sort()) {
        if (!props.has(req)) continue; // schema bug, not description drift
        if (tool.description.includes(req)) continue;
        findings.push(
          mkFinding(
            "tool.schema-description-drift",
            entry,
            span,
            `tool "${tool.name}": required param \`${req}\` is absent from a description that documents its peers — the model is never told about an argument it must supply`,
            spanTokens
          )
        );
      }
    }
  }
  return findings;
}

// Shared regexes reused by cache.volatile-before-static.
export { ISO_DATE_RE, VERSION_PIN_RE };
