/**
 * Build-time dogfood data (SPEC §11 dogfood gate, mirrored on the landing
 * page): runs the REAL chaff analyzer against this repo's OWN root
 * `chaff.config.json` + `CLAUDE.md` — the working agreements this repo holds
 * itself to. A Server Component data source, never shipped to the client
 * bundle, so the number on `/` can never drift from what
 * `evals/dogfood.eval.test.ts` and `chaff analyze` actually print against
 * the same committed file.
 */
import path from "node:path";

import { analyzeSets, loadSets, type Result } from "chaff";

// Matches evals/dogfood.eval.test.ts's pinned date. This repo's own
// CLAUDE.md has no date-relative content today, so the exact date does not
// change the result — pinned anyway so the run stays reproducible if that
// ever changes.
export const DOGFOOD_TODAY = "2026-08-08";

// `process.cwd()`, not `import.meta.url` — see the identical note in
// lib/case-study.ts: webpack statically analyzes `new URL(relative,
// import.meta.url)` as an asset reference. `next build` always runs with
// cwd = apps/web, two levels below the repo root.
const REPO_ROOT = path.resolve(process.cwd(), "..", "..");

let cached: Promise<Result> | null = null;

/** Memoized: analyzed once per build, not once per page. */
export function loadDogfood(): Promise<Result> {
  cached ??= (async () => {
    const { sets } = await loadSets({ cwd: REPO_ROOT });
    return analyzeSets(sets, { today: DOGFOOD_TODAY });
  })();
  return cached;
}
