/**
 * Isomorphic core surface (SPEC §4): everything here runs identically in
 * Node, the GitHub Action, and a browser Web Worker. No node:* anywhere
 * under src/core — enforced by ESLint and tsconfig.core.json.
 */
export { analyze, analyzeSets, type AnalyzeOptions } from "./analyze.js";
export { classifyEntry, inferKind, type Classified, type ClassifyInput } from "./classify.js";
export {
  ChaffConfigSchema,
  defineConfig,
  type ChaffConfig,
  type ChaffConfigInput,
  type EntryDecl,
  type FailOn,
  type SetDecl,
} from "./config.js";
export { ChaffError, type ChaffErrorCode } from "./errors.js";
export { normalizeText, utf8Length } from "./normalize.js";
export {
  FindingSchema,
  ResultSchema,
  SpanSchema,
  parseResult,
  type Finding,
  type Result,
  type SetResult,
  type Span,
} from "./result.js";
export { toCanonicalJson } from "./report/json.js";
export { formatProfile, formatText } from "./report/text.js";
export { formatGithub, formatGithubSummary } from "./report/github.js";
export { formatExplain, knownRuleIds } from "./report/explain.js";
export {
  extractSections,
  jaccard,
  maskText,
  shingles,
  splitSentences,
  words,
  type Section,
} from "./prose.js";
export { sniffToolDefs, type NormalizedTool, type SniffedToolDefs } from "./tooldefs.js";
export { STALE_AFTER_DAYS } from "./rules/checks.js";
export { DUPLICATION_MIN_WORDS, DUPLICATION_THRESHOLD } from "./rules/duplication.js";
export {
  RULESET_VERSION,
  getRule,
  getRuleOrNull,
  rules,
  type RuleMeta,
  type RuleEvidence,
  type RuleSeverity,
  type RuleTier,
} from "./rules/registry.js";
export { countRefTokens, REF_TOKENIZER } from "./tokens.js";
export { MEMORY_BYTE_LIMIT, MEMORY_LINE_LIMIT } from "./memory.js";
export { buildBrowserContextSet, type BrowserFile, type BuildBrowserSetOptions } from "./browser-loader.js";
export { MAX_BROWSER_FILE_BYTES, MAX_IMPORT_HOPS, MAX_SET_BYTES, MAX_SET_ENTRIES } from "./limits.js";
export type {
  ContextSet,
  Entry,
  EntryKind,
  EntryOrigin,
  Harness,
  ImportRef,
  LoadClass,
} from "./types.js";
export { CHAFF_VERSION } from "./version.js";
