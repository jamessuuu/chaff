/**
 * chaff — deterministic static analysis for agent context files.
 *
 * Node entry ("." export, SPEC §4): the programmatic API plus the
 * isomorphic core. `analyze(set, opts)` is pure and sync; `loadFileSet`
 * (Node only) materializes a ContextSet from disk. No global state, no
 * config discovery inside `analyze`.
 */
export * from "./core/index.js";
export { loadFileSet, type LoadFileOptions } from "./node/loader.js";
export { runCli, type CliIo } from "./cli/run.js";
