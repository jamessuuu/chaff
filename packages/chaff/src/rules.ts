/**
 * Rule catalog entry ("./rules" export, SPEC §4): ids, tiers, evidence
 * kinds, claims, and fix recipes — the single registry `chaff explain`
 * and the web rule pages render from.
 */
export {
  RULESET_VERSION,
  getRule,
  getRuleOrNull,
  rules,
  type RuleMeta,
  type RuleEvidence,
  type RuleSeverity,
  type RuleTier,
} from "./core/rules/registry.js";
