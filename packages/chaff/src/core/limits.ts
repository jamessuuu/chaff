/**
 * Shared set-size limits (SPEC §9): "this is a context set, not a codebase."
 * One source so the Node loader and the browser loader enforce the same
 * numbers instead of drifting.
 */
export const MAX_SET_ENTRIES = 500;
export const MAX_SET_BYTES = 5 * 1024 * 1024;
/** Documented Claude Code maximum import depth (SPEC Appendix). */
export const MAX_IMPORT_HOPS = 4;
/** Browser-only: a single dropped file over this size would freeze the tab reading it. */
export const MAX_BROWSER_FILE_BYTES = 2 * 1024 * 1024;
