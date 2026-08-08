# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: semver.

## [Unreleased]

### Added
- M6: the web app (`apps/web`, Next.js 16 App Router, React 19, TS strict +
  `noUncheckedIndexedAccess`, `output: "export"` — zero server functions,
  asserted in CI from both the source tree and the build artifacts by
  `scripts/assert-zero-functions.mjs`, not just claimed by the config).
  `/` — static landing with the honest rule-count headline computed from the
  registry at build time (structural + heuristic ship enforced today; the
  three planned-measured candidates are named as not-yet-run); renders with
  JavaScript disabled (Playwright-verified). `/analyze` — paste, or drop
  files/a folder (File System Access API with a `webkitdirectory` fallback),
  running the real `chaff/browser` core in a Web Worker; nothing is
  uploaded, verifiable in the Network tab and automated by an e2e test that
  asserts every request fired during an analysis is a same-origin GET. New
  `src/core/browser-loader.ts` (`buildBrowserContextSet`) is the in-memory
  equivalent of the Node loader's materializer — pure, no `node:*`, resolves
  `@`-imports, cycles, depth, and `paths:`-scoped rule files against a
  provided file map instead of the filesystem; `src/core/posix-path.ts` and
  `src/core/limits.ts` (shared MAX_SET_ENTRIES/MAX_SET_BYTES/MAX_IMPORT_HOPS,
  now single-sourced from node/loader.ts too) support it. `/rules` and
  `/rules/<id>` — generated at build time from the committed registry via
  `generateStaticParams`, each planned-measured rule rendering its explicit
  "not yet measured" state; graveyard page shell. `/case-study` — chaff run
  on a real 231-line Claude Code context file via a **redacted derivative**
  committed under `fixtures/case-study/{before,after}/` (machine paths,
  employer/client names, and emails replaced with placeholders; a CI
  secret-scan runs over `fixtures/**` on every push); numbers are computed
  at build time by the real Node `analyze()` API against the committed
  fixtures, not hand-typed — before: 4,174 resident ref tok, 4 heuristic
  findings (0 enforced, so chaff% reads 0.0% — Decision 6 demonstrated on
  real data); after: 2,170 resident ref tok (-48%), 0 findings, the
  ~110-line Chrome/Agent-Browser archaeology moved to an on-demand
  `paths:`-scoped rule file. Global chrome: chip-mark favicon + "Built by
  James Lorenz Santos" + portfolio/repo links on every page (Playwright-
  verified across all routes), no hire-me CTA. `pnpm brand` +
  `scripts/brand-drift-check.mjs` (regenerates `apps/web/public/brand/` and
  fails CI on any diff from a fresh `brand.mjs` run). SECURITY.md filled in
  full: the browser-only privacy claim and how to verify it, the
  no-executable-config decision, and the reverse threat (review a `--json`
  result before pasting it publicly). Fixed a real cross-environment bug
  found via the isomorphism/e2e work: `decode-named-character-reference`
  (a micromark transitive dependency) ships a "browser" conditional export
  that calls `document.createElement` at module scope to decode HTML
  entities — fatal in a Web Worker, which has no `document`; the package
  already ships a DOM-free "worker" condition for exactly this case, so
  `next.config.ts` aliases the specifier to its Node-resolved path (which
  naturally picks the DOM-free build) rather than patching the dependency.
  Tests: `evals/isomorphism.eval.test.ts` — the browser loader and the Node
  loader produce byte-identical canonical `Result` JSON across 24 real
  fixture sets (10 `evals/clean/*` + 8 config-driven + 5 single-file/paste-
  mode `evals/cases/*`, including import resolution, cycles, tool-defs,
  memory, monorepo nesting, and declared kind/load overrides); a new
  `getRuleOrNull` export on `chaff/rules` backs the rule-detail page's
  static-param safety. `packages/chaff/src/core/browser-loader.test.ts`
  (11 unit tests). Playwright e2e (`apps/web/e2e/`, tagged `@smoke`,
  replacing the CI echo no-op): no-JS landing render, footer+favicon on
  every route, a real worker analysis producing a real finding with a
  network-activity assertion, and the planned-measured rule's honest
  detail-page state. `apps/web/scripts/measure-worker-size.mjs` measures
  the o200k_base rank-table chunk by finding the largest JS chunk no page
  statically references (it's dynamically imported only inside the Worker):
  **980.2 KB gzipped, 1.94 MB raw** — published in the README.
- M3: full v1 rule engine (ruleset v2). Four new structural rules —
  `import.cycle`, `import.depth-exceeded`, `tool.schema-description-drift`
  (backtick-identifier matching contract, false negatives preferred over
  false positives), `budget.resident-exceeded` (exit 3, distinct from
  exit 1) — and all eight heuristics, labeled `unmeasured` in every
  reporter line and excluded from the chaff score:
  `duplication.cross-file` / `duplication.within-file` (normalized 5-gram
  shingles, Jaccard ≥ 0.8 over heading sections), `stale.date-reference`
  (--today-relative, 180 days), `stale.version-pin`,
  `count.enumeration-mismatch`, `cache.volatile-before-static`,
  `skill.description-not-routing-shaped`, `structure.narrative-section`.
  The three planned measured rules ship as registry placeholders
  (`plannedMeasured: true`, tier heuristic) so `chaff explain` is honest
  until the M5 evals land. Tool-def shape sniffers (Anthropic / MCP
  tools-list / OpenAI / .mcp.json — unrecognized JSON skipped with the
  printed reason). `chaff explain <ruleId>` from the single registry;
  github reporter (annotations + job summary via GITHUB_STEP_SUMMARY) and
  the `chaff ci` alias; `--fix` applying mechanical span-local edits only
  (dead/cyclic import removal) with BOM/CRLF-preserving offset mapping,
  then re-analyzing so the exit code describes the post-fix state.
  UNVERIFIED line in the text reporter (heuristic-flagged resident tokens,
  deduplicated, excluded from the score). Evals: golden set grown to 43
  exact-match cases covering every implemented rule plus a near-miss
  negative each; false-positive suite of 10 clean real-shaped sets with
  zero enforced findings and snapshotted heuristic counts; determinism
  eval (CRLF/BOM, entry-order shuffle, path-separator variants →
  byte-identical Result, plus a committed cross-OS pin).
- M2: context sets + profiler. Multi-entry `ContextSet` materialization from
  `chaff.config.json` (Zod-parsed, unknown keys rejected, no executable
  code; `.mjs`/`.ts` accepted via dynamic import for `defineConfig()`);
  `chaff init` discovery over the SPEC §3 list with the ancestor walk
  bounded to the git root; full `@`-import resolution — importer-relative,
  four-hop depth bound, cycle broken at first repeat, each file counted
  once, external targets resolved but counted separately (SPEC §9); the
  doc-derived claude-code load table (`.claude/rules` `paths:` scoping,
  skill/subagent description-resident + body-on-demand, subdirectory
  CLAUDE.md on-demand, memory topics) with declaration-only `generic`
  semantics and the printed note; `--from-instructions-log` ground truth
  (pinned hook-log shape, mismatch degrades to modeled classification with
  a warning — never a wrong number); `chaff profile` + the §7 profiler
  output (per-entry RESIDENT breakdown with `@imports` / html-comment /
  line-count annotations, ON-DEMAND, DROPPED, EXTERNAL, skill-description
  aggregation); CLI `--config` / `--set` / `--harness` / `--model` /
  `--budget-tokens` / `--only` / `--ignore` and config-driven `failOn` /
  `ignore` / `today`; set caps (500 entries / 5 MB → `SET_TOO_LARGE`,
  exit 4); budget-without-model → `BUDGET_MODEL_MISSING` (Decision 5).
  Eval: profile fixture matched to hand-computed token counts and pinned
  text, import-edge fixtures, hook-log fixtures.
- M1: walking skeleton. Markdown parsing (mdast + frontmatter/GFM) with
  byte-accurate spans over normalized text (BOM strip, CRLF → LF); resident
  ref-token counting via gpt-tokenizer `o200k_base` — every number labeled
  with the tokenizer name; block-level HTML comments excluded from resident
  counts and MEMORY.md content past the 200-line / 25 KB cut counted as
  dropped (SPEC §2 Decision 2); two structural rules
  (`import.broken-target`, `memory.index-over-read-limit`); text + canonical
  JSON reporters; exit codes 0/1/2/4; CLI `chaff analyze <path>` with
  `--json`, `--today`, `--fail-on`; Zod at the Result and frontmatter
  boundaries; determinism pinned by a byte-identical `--json` unit test;
  3 golden eval cases scored by set equality.
- M0: pnpm workspace (chaff / evidence; apps/web deferred to M6), TS strict +
  `noUncheckedIndexedAccess`, ESLint 9 flat config with the src/core
  no-node-builtins boundary rule, Vitest 4 unit+eval projects, five-stage CI
  (typecheck → lint → unit → e2e:smoke → eval) plus build + pack-check guards,
  MIT license with brand-asset carve-out, SECURITY.md threat-topic stub,
  SPEC committed.
