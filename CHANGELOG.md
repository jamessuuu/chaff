# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: semver.

## [Unreleased]

### Added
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
