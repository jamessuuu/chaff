# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: semver.

## [Unreleased]

### Added
- **Mechanism diagram** (`scripts/diagram.mjs`): resident vs. on-demand vs. dropped, three bands sized
  to real token counts read from `fixtures/case-study/before/` by running chaff's own core — never
  hand-typed. Deterministic (no `Math.random`, no webfont, no network), committed as inline SVG with a
  real `<title>`/`<desc>`, and CI drift-checked (`pnpm ci:diagram-drift`, wired into `ci.yml` alongside
  brand-drift). Rendered on `/` and `/docs/concepts`.
- **Demo recording**: `scripts/record-demo.mjs` (paste → analyze → findings against the live site) run
  and committed to `apps/web/public/demo/{chaff-demo.webm,chaff-poster.png}`, embedded on `/` via a new
  `DemoVideo` component — autoplay/muted/loop/playsinline, no controls, `prefers-reduced-motion` swaps
  to the poster frame and a real link via a pure-CSS rule (holds with JavaScript disabled). The
  recording script now injects a live, honest network-request counter for the duration of the
  recording only (never shipped), distinguishing same-origin GET (this site's own lazily-loaded code —
  expected) from upload/cross-origin (must stay zero) instead of claiming a flat "zero requests," which
  would have been false on a first-ever analysis.
- **`/docs`**: install, a five-minute quickstart ending in a real finding (real captured CLI output, not
  invented), concepts (resident/on-demand/dropped, the chaff% numerator), rule tiers, the rule admission
  pipeline described honestly as specified-but-not-yet-run, failure modes and exit codes, and
  limitations. Seven pages, all static, added to the zero-functions gate's expected route list.
- Landing page (`/`) rebuilt around evidence density (DESIGN-DIRECTION.md): hero profile readout (real
  resident/on-demand/dropped numbers) → the diagram → the demo recording → the two-tier honesty model →
  the dogfood result (this repo's own `chaff analyze`, 0 findings, 0.0%, previously invisible) → install.
- `fixtures/case-study/before/` extended with a genuine dropped-tokens example: `MEMORY.md` rewritten
  from an 18-line index to a realistic pre-cleanup version (inlined notes instead of links to topic
  files) that exceeds the documented 200-line read limit, and a pre-existing, unrelated on-demand rule
  (`.claude/rules/deploy-checklist.md`, unchanged in `after/`) so the fixture's real profile has a
  nonzero number in all three of resident/on-demand/dropped, not just resident. `before/chaff.config.json`
  updated to declare the `.claude/rules/*.md` glob to match. `/case-study`'s prose updated for the
  resulting fifth finding (`memory.index-over-read-limit`, enforced) and the case it demonstrates:
  chaff% can stay 0.0% even with an enforced finding present, when that finding's span anchors on
  already-dropped content rather than resident content (SPEC §7 Decision 6).

### Fixed
- **`chaff.vercel.app` was the wrong domain.** It resolves to an unrelated third-party site, not this
  project — the live deployment is `chaff-xi.vercel.app`. Fixed in `apps/web/src/app/layout.tsx`
  (`metadataBase`, Open Graph `url`) and every README reference; OG images and canonical links were
  silently pointing at someone else's site.
- **Header overflow below ~360px.** The nav and wordmark had no wrap behavior and visually overlapped
  at a 320px viewport. `Header.tsx` now wraps (`flex-wrap`) with reduced gaps on small screens; verified
  at 320px.
- **`/analyze`'s privacy copy overstated "watch nothing fire."** A first analysis in a fresh tab
  legitimately fetches this site's own worker code and the tokenizer's rank table (same-origin GET,
  lazily loaded by design — SPEC §10) — a literal Network-tab read shows those requests, not zero. Copy
  now states the real, narrower, and still-true claim: same-origin GET only, never a POST/PUT, never a
  third-party host.

### Gates added
- `pnpm ci:diagram-drift` (`scripts/diagram-drift-check.mjs`), wired into `ci.yml` next to brand-drift.
- `apps/web/e2e/diagram.spec.ts` and `apps/web/e2e/demo-video.spec.ts` (new, both `@smoke`): the inline
  diagram's title/desc and amber-only-on-dropped rule, the video's required attributes and reduced-motion
  fallback, and that the demo assets are real non-empty files served with correct MIME types (which
  required teaching `apps/web/scripts/serve-out.mjs` about `.png`/`.webm`, previously served as
  `application/octet-stream` and treated as a forced download by Chromium).
- `apps/web/e2e/landing-no-js.spec.ts` and `chrome.spec.ts` extended for the rebuilt landing page and
  the seven new `/docs/*` routes.
- **`budget.resident-exceeded` no longer inflates chaff% to ~100%.** The finding anchored its span on
  the ENTIRE largest-resident-contributor file while the honest "amount over budget" only landed in the
  informational `tokens.count`; `computeSpanTokens` (the function behind `score.chaffTokens`/`chaffPct`)
  ignored `tokens.count` and re-sliced the anchor span instead, so a set 28% over budget reported
  100.0% chaff — the vanity number SPEC §7 Decision 6 exists to forbid. Fixed by excluding this
  set-level aggregate rule from `computeSpanTokens`'s enforced-tier numerator entirely (full exclusion,
  not a point-anchor): the breach is still reported and still drives exit code 3, but no longer claims
  the whole file as removable. `packages/chaff/src/core/analyze.ts`.
- **`tool.schema-description-drift` false-positived on legitimate descriptions.** Any backtick-quoted
  multi-word identifier in a tool description — including one mentioned only as a prose reference to
  another tool's convention — was flagged as "documented but absent from the schema", failing CI under
  the default `--fail-on enforced` on well-written files. Forward-drift matching now additionally
  requires an explicit adjacent parameter cue ("the `X` parameter/argument/field/option/flag",
  "pass/set/use `X`", "`X` (required)") before a token counts as a claim about the tool's own schema.
  The rule stays tier `enforced`/`structural` — the narrower contract is still fully deterministic, so
  no demotion was needed. `packages/chaff/src/core/rules/checks.ts`.
- **Nested HTML comments were counted fully resident.** `parseMarkdown`'s block-comment detector only
  scanned root's direct children, so a `<!-- -->` comment inside a blockquote or list item was left in
  place instead of stripped. Detection now recurses into flow-content containers (blockquote, list,
  listItem, footnoteDefinition) at any depth, while still ignoring comments embedded mid-paragraph.
  `packages/chaff/src/core/parse.ts`.
- **The SPEC §11 dogfood gate now exists.** Root `chaff.config.json` + `CLAUDE.md` (chaff's own working
  agreements) plus `evals/dogfood.eval.test.ts`, asserting `chaff analyze --fail-on enforced` exits 0
  and zero enforced findings on the repo's own context set — folded into the existing `pnpm eval` CI
  stage.
- **Case-study line count.** README, this file, and `/case-study` said "231 lines"; the committed
  `fixtures/case-study/before/CLAUDE.md` is 233 by `wc -l` and by chaff's own `profile.entries[].lines`.
  Corrected in prose (README, CHANGELOG, SPEC §10); `/case-study` now reads the line count from the
  analyzer's own output at build time instead of a hardcoded number, so it cannot decay again.

### Gates added
- `evals/golden.eval.test.ts` now asserts `score.chaffTokens`/`chaffPct` on every case (previously only
  ruleId/tier/evidence/file/span), plus a new case, `budget-exceeded-proportional`, pinning that a
  budget breach co-occurring with a real removable finding (a broken import) yields a chaff% derived
  from the real finding's span alone (20%), not the whole file (which would read 100%).
- `evals/clean/{anthropic,mcp,openai}-tools` each gained a multi-word backtick identifier used as a
  prose reference to another tool's convention (not a parameter claim), so the false-positive suite's
  zero-enforced-findings bar now actually covers that shape.
- New unit coverage: `packages/chaff/src/core/parse.test.ts` (nested/inline comment detection),
  `analyze.test.ts` (nested comments excluded from resident tokens end to end), `rules/checks.test.ts`
  (the exact reviewer repro for the drift false positive, plus each cue shape that must still fire).
- **Release-standard R6 pass (2026-09-06).** The underlying hostile-input handling was already sound —
  `node/loader.test.ts` and `node/config-loader.test.ts` already pinned `SET_TOO_LARGE`, malformed
  config JSON, and directory-as-entry at the loader/config layer — but nothing exercised the SAME
  hostile inputs through the actual CLI entry point (`runCli`/`dist/cli/main.js`) end to end. Added 7
  cases to `packages/chaff/src/cli/run.test.ts`: a missing file (already covered, re-verified), an
  empty file (0 bytes — valid trivial input, exit 0, not an error), a file over the 5 MB
  `MAX_SET_BYTES` limit (`SET_TOO_LARGE`, exit 4), a malformed config file (invalid JSON,
  `CONFIG_INVALID`, exit 4), an empty config file, a directory passed where a file was expected
  (`ENTRY_UNREADABLE`, exit 2), non-UTF-8 binary content (no crash), and a wrong-type
  `--budget-tokens` argument — each asserting the stated `chaff: error <CODE>` message and exit code,
  with an explicit assertion that no raw Node stack trace reaches stderr. Verified by manually running
  every case above against the built CLI (`dist/cli/main.js`) before writing the test, confirming the
  existing behavior rather than assuming it: unit tests 176 → 183, all passing.

### Changed
- Root `package.json` (the private pnpm workspace root, not the published package) gained a
  `description`, a `repository` field, and its `version` synced to `1.0.0-rc.1` — matching
  `packages/chaff/package.json` and this file's latest tagged entry, instead of the placeholder
  `0.0.0` a stranger running `cat package.json` at the repo root would otherwise read as "nothing has
  shipped." `packages/chaff` (the actually-published package) already carried an honest version,
  `repository`, and `description`; this only fixes the root's metadata to agree with it.

## [1.0.0-rc.1] - 2026-08-09

### Added
- M7 (publish readiness, SPEC §13): root [`action.yml`](action.yml) — a
  composite GitHub Action running `chaff ci`, which is a single
  self-contained command (SPEC §5) that prints GitHub Actions annotations
  with **real file/line/col spans** (chaff findings carry byte-accurate
  positions from the markdown parse, unlike a JSON-path-only finding) and
  appends a job-summary table (chaff%, resident tokens, per-tier counts)
  in one pass — no decoupled probe-then-report split needed. Inputs
  `config`/`fail-on`/`set`/`version`, output `exit-code`. This required
  fixing a real gap: the `ci` CLI command previously accepted **no flags at
  all** (hardcoded `--reporter=github --fail-on=enforced --summary`, no
  `--config`/`--set`/`--fail-on` override), which meant the Action's own
  documented inputs had nothing to forward to. `ci` now takes the same
  shared options as `analyze` plus an optional `--fail-on` (still defaults
  to `enforced`). That in turn surfaced a second latent bug in
  `loadSets`: an explicit `--config` was resolved via Node's actual
  `process.cwd()` (through `path.resolve` inside `loadConfig`) instead of
  the passed-in `cwd` option — invisible in production, where the CLI's
  `io.cwd` always equals `process.cwd()`, but wrong for the programmatic
  API contract and now exercised directly by the Action. Fixed in
  `packages/chaff/src/node/loader.ts`. Verified by hand-executing every
  shell step in `action.yml` against a real scratch fixture (default
  inputs, `--fail-on none` override, custom `--config`/`--set`, and the
  clean/no-findings case) with the built CLI standing in for `npx chaff@1`,
  and by validating the YAML with the `yaml` package. `.github/workflows/release.yml`:
  tag-triggered (`v*`), the full five-stage gate unabridged (mirrors
  `ci.yml` stage for stage, not a subset) + a tag-vs-`package.json` version
  check before `pnpm publish --access public --provenance`; committed but
  never triggered or dry-run against the real registry — publishing stays
  James's call. `scripts/pack-check.mjs` now does what its own original
  comment described but didn't yet do: after the exports/bin inspection, it
  `npm install`s the packed tarball into a clean scratch directory (no
  workspace symlinks, no hoisted devDependencies) and runs the INSTALLED
  bin's `chaff analyze` against a minimal fixture (a single CLAUDE.md with
  a broken `@`-import, written inline — zero dependency on `evals/`
  layout), asserting the exact expected exit code (1) and finding
  (`import.broken-target`) in the JSON output. This is the one check the
  exports/bin inspection alone could not do: it proves the tarball's
  `files` entry ships everything the CLI needs at runtime, including real
  (non-hoisted) dependency resolution for commander/gpt-tokenizer/
  mdast-util-\*/yaml/zod. README rewritten for publish readiness: an
  explicit rule-count table (6 structural + 8 running heuristic + 3
  `plannedMeasured` placeholders with **no detector implemented**, zero
  measured — replacing the SPEC's aspirational "3 of 15" framing with the
  current, honest one), an Install section (CLI quick-start + Action
  usage), a `/doctor` prior-art section (paragraph + comparison table),
  a Limitations section (SPEC §12, including the explicit note that the
  `--tokenizer anthropic` exact mode is designed but **not implemented** in
  this release), an exit-code table with a "who fixes it" column, and a
  "SHARP TOOL" positioning statement. **SECURITY.md fix:** the CLI/Action
  paragraph previously described `--tokenizer anthropic:<model>` as a
  shipping, working, opt-in exception to chaff's zero-network claim — that
  flag does not exist anywhere in `packages/chaff/src` (confirmed by
  `grep`; M4/tokenizer calibration has not landed). Rewrote the paragraph
  to state the current, verified-by-inspection reality (zero network calls,
  full stop, no `--tokenizer` flag exists) and to describe the M4 design as
  a not-yet-shipped plan rather than a live feature. Version bumped to
  `1.0.0-rc.1` (from `0.1.0-alpha.0`) in `packages/chaff/package.json`,
  `CHAFF_VERSION`, and the determinism eval's golden `chaffVersion`
  snapshot. New CLI test (`run.test.ts`): `ci` honors `--config`/`--set`/
  `--fail-on` and rejects an unknown `--set` (exit 4) — proves the flags
  actually reach the loader, not just that they parse.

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
  on a real 233-line Claude Code context file via a **redacted derivative**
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
