/**
 * The rule catalog (SPEC §6). Single registry: `chaff explain` and the web
 * rule pages render from this same data, so the catalog cannot drift from
 * the docs. Two tiers (gate axis) × three evidence kinds (honesty axis),
 * printed separately on every finding.
 *
 * M1 ships the first two structural rules. Structural rules assert
 * deterministic facts about the artifact — they make no behavioral claim,
 * so they need no eval (SPEC §6). The measured tier lands at M5.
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
  /** Fix recipe (prose; mechanical --fix lands at M3). */
  fix: string;
}

/** Bumped whenever the catalog changes (SPEC §2 Result.rulesetVersion). */
export const RULESET_VERSION = 1;

export const rules: readonly RuleMeta[] = [
  {
    id: "import.broken-target",
    tier: "enforced",
    evidence: "structural",
    severity: "high",
    claim:
      "An @-import names a target file that does not exist, so content the author expects to be resident never loads.",
    rationale:
      "Claude Code inlines @path/to/import references (relative and absolute) at launch, skipping code spans and fenced code blocks (code.claude.com/docs/en/memory). A missing target fails silently from the author's point of view.",
    fix: "Fix the path, or remove the import if the target is gone for good.",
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
