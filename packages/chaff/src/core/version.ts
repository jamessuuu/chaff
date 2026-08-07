/**
 * Single source of truth for the version stamped into every Result
 * (`chaffVersion`, SPEC §2). Core cannot read package.json (no I/O in
 * src/core — SPEC §4), so this constant is kept in sync with
 * packages/chaff/package.json by a unit test (version.test.ts) rather than
 * by trust.
 */
export const CHAFF_VERSION = "0.1.0-alpha.0";
