/**
 * Main-thread <-> Worker message shapes for /analyze. Type-only where it
 * touches `chaff` (`import type` is erased by `verbatimModuleSyntax` — SPEC
 * §5 boundary: nothing on the main thread may pull in the o200k_base rank
 * table, so this file must never import a VALUE from "chaff"/"chaff/browser").
 */
import type { Result } from "chaff";

/** One file already read into memory on the main thread (nothing is uploaded — read locally, handed to the Worker). */
export interface WorkerFileInput {
  path: string;
  text: string;
}

export interface AnalyzeRequest {
  kind: "analyze";
  requestId: string;
  files: WorkerFileInput[];
  /** ISO date (YYYY-MM-DD); omitted lets the worker use the system date, like the CLI without --today. */
  today?: string;
}

export type AnalyzeResponse =
  | { kind: "result"; requestId: string; ok: true; result: Result; today: string }
  | { kind: "result"; requestId: string; ok: false; error: string };
