/**
 * The rule catalog (SPEC §6). Single registry: `chaff explain` and the web
 * rule pages render from this same data, so the catalog cannot drift from
 * the docs. Two tiers (gate axis) × three evidence kinds (honesty axis),
 * printed separately on every finding.
 *
 * Structural rules assert deterministic facts about the artifact — they
 * make no behavioral claim, so they need no eval. Heuristics are labeled
 * `unmeasured` in every reporter line and never fail a build by default.
 * The three planned measured rules ship here as HEURISTIC placeholders
 * with `plannedMeasured: true` — the tier flips only when the committed
 * eval passes the admission test (M5, SPEC §8). Never pad the enforced tier.
 */
export type RuleTier = "enforced" | "heuristic";
export type RuleEvidence = "measured" | "structural" | "unmeasured";
export type RuleSeverity = "high" | "medium" | "low" | "info";

export interface RuleMeta {
  id: string;
  tier: RuleTier;
  evidence: RuleEvidence;
  severity: RuleSeverity;
  /** One-sentence claim. */
  claim: string;
  /** Rationale, with a citation where one exists. */
  rationale: string;
  /** Fix recipe. */
  fix: string;
  /**
   * A measured rule this catalog plans to admit through the SPEC §8
   * pipeline. Until the eval passes, the rule stays tier "heuristic" and
   * `chaff explain` says so — the catalog never claims a delta it cannot
   * show.
   */
  plannedMeasured?: boolean;
}

/** Bumped whenever the catalog changes (SPEC §2 Result.rulesetVersion). */
export const RULESET_VERSION = 2;

export const rules: readonly RuleMeta[] = [
  // ── Structural (enforced): deterministic facts, no behavioral claim ────
  {
    id: "import.broken-target",
    tier: "enforced",
    evidence: "structural",
    severity: "high",
    claim:
      "An @-import names a target file that does not exist, so content the author expects to be resident never loads.",
    rationale:
      "Claude Code inlines @path/to/import references (relative and absolute) at launch, skipping code spans and fenced code blocks (code.claude.com/docs/en/memory). A missing target fails silently from the author's point of view.",
    fix: "Fix the path, or remove the import if the target is gone for good (mechanical: remove the dead import line).",
  },
  {
    id: "import.cycle",
    tier: "enforced",
    evidence: "structural",
    severity: "medium",
    claim:
      "An @-import chain returns to a file already on the chain; the loader breaks the cycle at first repeat, so the second visit is a no-op the author probably did not intend.",
    rationale:
      "Import resolution counts each file once and breaks cycles at the first repeat (SPEC §9). The cyclic edge adds no content — it only obscures what actually loads.",
    fix: "Remove the cyclic import edge (mechanical: remove the import line); keep imports a tree.",
  },
  {
    id: "import.depth-exceeded",
    tier: "enforced",
    evidence: "structural",
    severity: "high",
    claim:
      "An @-import sits more than four hops from the declared file, past the documented maximum — its content silently never loads.",
    rationale:
      'code.claude.com/docs/en/memory: imports have a "maximum depth of four hops". Content behind hop five fails silently.',
    fix: "Flatten the chain: import the deep file from a file within four hops, or inline the content.",
  },
  {
    id: "memory.index-over-read-limit",
    tier: "enforced",
    evidence: "structural",
    severity: "medium",
    claim:
      "MEMORY.md content past the first 200 lines or 25 KB (whichever comes first, measured after frontmatter and HTML comments are stripped) is dropped on load and never reaches the model.",
    rationale:
      'code.claude.com/docs/en/memory: the first 200 lines or the first 25KB, whichever comes first, is loaded; "everything past the limit is dropped on the next load".',
    fix: "Keep MEMORY.md an index under the limit and move detail into topic files, which load on demand.",
  },
  {
    id: "tool.schema-description-drift",
    tier: "enforced",
    evidence: "structural",
    severity: "medium",
    claim:
      "A tool description documents a parameter that its inputSchema does not declare, or a required schema parameter is missing from a description that documents its peers.",
    rationale:
      "The schema is what the model can actually call; the description is what it reads. When they disagree, the model is being taught arguments that will be rejected, or never told about arguments it must supply. Matching contract: backtick-quoted snake_case/camelCase identifiers, tool names and schema enum values excluded; a forward-drift candidate (documented, absent from the schema) additionally requires an explicit adjacent parameter cue — \"the `X` parameter/argument/field/option/flag\", \"pass/set/use `X`\", \"`X` (required)\" — so a name mentioned only as a prose reference to another tool's convention is never flagged. False negatives are preferred over false positives (SPEC §12).",
    fix: "Make the description and inputSchema agree: add the missing property, or correct the documented name.",
  },
  {
    id: "budget.resident-exceeded",
    tier: "enforced",
    evidence: "structural",
    severity: "high",
    claim: "The set's resident total exceeds its declared resident-token budget.",
    rationale:
      "A budget is an assertion the team chose to enforce; exceeding it is exit 3, deliberately distinct from exit 1 — different fix, different owner (SPEC §7). Budgets are model-relative (Decision 5), so a budget with no model named is a config error.",
    fix: "Move content on-demand (path-scoped rules, skills, topic files) or raise the budget deliberately.",
  },

  // ── Heuristic (unmeasured): believed, not yet measured — labeled ───────
  {
    id: "duplication.cross-file",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "medium",
    claim:
      "Two co-loading resident files contain near-duplicate sections (normalized 5-gram shingle similarity ≥ 0.8) — the same instruction paid for twice on every turn.",
    rationale:
      "Duplicated doctrine drifts: one copy gets edited, the other keeps asserting the old rule. Believed harmful; not yet measured (SPEC §6).",
    fix: "Keep one canonical statement and delete the copy, or replace it with a one-line pointer.",
  },
  {
    id: "duplication.within-file",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "low",
    claim:
      "One file restates the same section twice (normalized 5-gram shingle similarity ≥ 0.8).",
    rationale:
      "Within-file repetition is usually an append-instead-of-edit scar. Believed harmful; not yet measured.",
    fix: "Merge the two statements into the earlier one and delete the later copy.",
  },
  {
    id: "stale.date-reference",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "low",
    claim:
      "A dated claim in resident prose is older than 180 days (relative to --today) — it reads as current but probably is not.",
    rationale:
      "Instruction files accrete dated facts that keep loading long after they stop being true. Date-relative by construction: deterministic only with --today pinned (SPEC §9).",
    fix: "Re-verify the claim and refresh or delete the date; keep history in git, not in resident context.",
  },
  {
    id: "stale.version-pin",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "low",
    claim:
      "A pinned build/version string sits in resident prose — version pins go stale silently and then mislead.",
    rationale:
      "A version in prose (\"2.1.220\") is a fact with an expiry date and no expiry marking. Believed harmful; not yet measured.",
    fix: "State the behavior, not the build number — or move the pin into a lockfile/config the tooling owns.",
  },
  {
    id: "count.enumeration-mismatch",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "medium",
    claim:
      "Prose announces a count (\"three worlds\") that contradicts the list that follows it.",
    rationale:
      "A wrong count means the list changed and the sentence did not — the model is told N and shown M. Promoted to structural once the extractor's false-positive rate is measured on the clean suite (SPEC §6).",
    fix: "Update the count, or drop the number from the sentence so the list is the single source of truth.",
  },
  {
    id: "cache.volatile-before-static",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "medium",
    claim:
      "A volatile block (dates, version pins) sits ahead of the static bulk of a resident file, so every edit to it invalidates the prefix cache for everything below.",
    rationale:
      "Prompt caching is prefix-based: cache reads bill at roughly a 0.1× multiplier, and an early-changing byte forfeits that for the whole remainder. Exact cost quantification lands with pricing manifests (M4).",
    fix: "Move volatile status to the end of the file, or into an on-demand file.",
  },
  {
    id: "skill.description-not-routing-shaped",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "medium",
    claim:
      "A skill/subagent description states no trigger condition (none of: use / when / whenever / before / after / trigger / invoke / load) — and the description is the only resident part of the skill.",
    rationale:
      "The router sees only the description; a description that names no trigger gives the router nothing to match on. Believed harmful; not yet measured.",
    fix: "Rewrite the description as a routing rule: what the skill does + exactly when to use it.",
  },
  {
    id: "structure.narrative-section",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "low",
    claim:
      "A resident section (3+ sentences, 40+ words) contains zero imperative sentences — narrative that costs tokens without directing behavior.",
    rationale:
      "Resident context should direct action; story-shaped sections pay rent every turn without issuing an instruction. Believed harmful; not yet measured.",
    fix: "Compress the narrative to the imperative rules it implies, or move it on-demand.",
  },

  // ── Planned measured (SPEC §8 pipeline; heuristic until admitted) ──────
  {
    id: "contradiction.superseded-instruction",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "high",
    plannedMeasured: true,
    claim:
      "A superseded instruction stays resident alongside its correction; with two contradictory rules loaded, the model may pick either.",
    rationale:
      'code.claude.com/docs/en/memory: "If two rules contradict each other, Claude may pick one arbitrarily." Detector + committed eval land at M5 (SPEC §8) — until the admission test passes, this rule reports nothing and gates nothing.',
    fix: "Delete the superseded statement; keep corrections in git history, not in resident context.",
  },
  {
    id: "resident.on-demand-knowledge",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "high",
    plannedMeasured: true,
    claim:
      "Reference knowledge (archaeology, mechanisms, postmortems) rides resident when its operational residue is one line plus an on-demand file.",
    rationale:
      "The flagship candidate (SPEC §10 case study). Detector + committed eval land at M5 — until the admission test passes, this rule reports nothing and gates nothing.",
    fix: "Keep one routing line resident; move the knowledge to a path-scoped rule or topic file.",
  },
  {
    id: "tool.description-collision",
    tier: "heuristic",
    evidence: "unmeasured",
    severity: "medium",
    plannedMeasured: true,
    claim:
      "Two tools in one set describe themselves so similarly the model cannot reliably choose between them.",
    rationale:
      "Detector + committed eval land at M5 (SPEC §8) — until the admission test passes, this rule reports nothing and gates nothing.",
    fix: "Differentiate the descriptions: name the distinct trigger for each tool, not the shared capability.",
  },
];

export function getRule(id: string): RuleMeta {
  const rule = rules.find((r) => r.id === id);
  if (!rule) throw new Error(`unknown rule id: ${id}`);
  return rule;
}

/** Lookup for validation paths (CLI --only/--ignore): null instead of throw. */
export function getRuleOrNull(id: string): RuleMeta | null {
  return rules.find((r) => r.id === id) ?? null;
}
