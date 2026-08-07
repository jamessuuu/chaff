# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: semver.

## [Unreleased]

### Added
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
