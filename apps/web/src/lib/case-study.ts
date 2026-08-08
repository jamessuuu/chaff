/**
 * Build-time case-study data (SPEC §10): runs the REAL chaff analyzer
 * (Node build, same package the CLI ships) against the committed, redacted
 * `fixtures/case-study/{before,after}` sets during `next build`. This is a
 * Server Component data source — it never ships to the client bundle — so
 * the numbers on `/case-study` can never drift from what
 * `npx chaff analyze` actually prints against the same committed files.
 *
 * Server-only: imports the Node entry (`chaff`), not `chaff/browser`.
 */
import path from "node:path";

import { analyzeSets, loadSets, type Result } from "chaff";

// Pinned so the committed fixtures always reproduce byte-identically
// (SPEC §9: date-relative rules need --today; fixtures always pin it).
export const CASE_STUDY_TODAY = "2026-08-09";

// `process.cwd()`, not `new URL(..., import.meta.url)`: webpack statically
// analyzes `new URL(relative, import.meta.url)` as an asset reference and
// tries to resolve it as a module, which fails for a plain directory of
// fixtures. `next build` always runs with cwd = this package's own
// directory (apps/web), two levels below the repo root.
const FIXTURES_ROOT = path.resolve(process.cwd(), "..", "..", "fixtures", "case-study");

async function analyzeFixture(dir: string): Promise<Result> {
  const { sets } = await loadSets({ cwd: path.join(FIXTURES_ROOT, dir) });
  return analyzeSets(sets, { today: CASE_STUDY_TODAY });
}

export interface CaseStudyData {
  before: Result;
  after: Result;
}

let cached: Promise<CaseStudyData> | null = null;

/** Memoized: both fixtures are analyzed once per build, not once per page. */
export function loadCaseStudy(): Promise<CaseStudyData> {
  cached ??= (async () => ({
    before: await analyzeFixture("before"),
    after: await analyzeFixture("after"),
  }))();
  return cached;
}
