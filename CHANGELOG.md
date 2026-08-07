# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: semver.

## [Unreleased]

### Added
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
