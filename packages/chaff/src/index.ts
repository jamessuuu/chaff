/**
 * chaff — deterministic static analysis for agent context files.
 *
 * Node entry ("." export, SPEC §4): the programmatic API plus the
 * isomorphic core. `analyze(set, opts)` is pure and sync; `loadFileSet`
 * (Node only) materializes a ContextSet from disk. No global state, no
 * config discovery inside `analyze`.
 */
export * from "./core/index.js";
export {
  loadFileSet,
  loadSets,
  type LoadSetOptions,
  type LoadedSets,
} from "./node/loader.js";
export { findConfig, loadConfig, type LoadedConfig } from "./node/config-loader.js";
export { discoverEntries, initConfig, type DiscoveryResult } from "./node/discovery.js";
export { parseInstructionsLog, type ParsedInstructionsLog } from "./node/hook-log.js";
export { applyFixes, type AppliedFix, type FixOutcome } from "./node/fixer.js";
export { runCli, type CliIo } from "./cli/run.js";
