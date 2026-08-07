/**
 * chaff — deterministic static analysis for agent context files.
 *
 * Node entry ("." export): the programmatic API plus the isomorphic core
 * (SPEC §4). The walking skeleton (parse → tokens → rules → report) lands
 * at M1; this module grows with it.
 */
export { CHAFF_VERSION } from "./core/version.js";
