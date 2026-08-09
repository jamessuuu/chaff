# chaff

**Deterministic static analysis for agent context files — CLAUDE.md, AGENTS.md,
system prompts, tool definitions. It tells you what your context window pays
for on every turn, and backs every enforced rule with evidence. No LLM in the
analysis path, no network, ever.**

> **Status: pre-release, M0–M7 landed; not yet published.** The design in
> [docs/SPEC.md](docs/SPEC.md) is approved and frozen for v1; implementation
> landed milestone by milestone, proven by the five-stage CI (typecheck →
> lint → unit → e2e:smoke → eval, plus build/pack-check/zero-functions/
> brand-drift/diagram-drift/secret-scan guards) and **273 tests** (176 unit +
> 97 eval, including 44 golden exact-match cases against the SPEC §11
> ≥40-case bar, a 10-set false-positive suite with zero enforced findings,
> and a byte-identical isomorphism eval across the Node, browser, and CLI
> builds), plus a 23-test Playwright smoke suite against the real static
> export. `1.0.0-rc.1` is built, pack-checked (a real `npm install
> <tarball>` + installed-bin `chaff analyze` run in a clean scratch
> directory — see `pnpm ci:pack-check`), and ready for `pnpm publish`; the
> actual publish and the first push of a `v*` tag are James's call, not this
> build's (`.github/workflows/release.yml` is committed, unrun).
>
> **What works today (M0–M3, M6–M7):** the full v1 rule engine — 6
> structural rules (enforced, no eval needed) and 8 heuristics (labeled
> `unmeasured` in every line of output, never fail a build by default) —
> running identically from the CLI, the isomorphic core, a browser Web
> Worker (see [apps/web](apps/web), the [live demo](#web-demo)), and the
> composite [`action.yml`](action.yml) GitHub Action. Context sets,
> `@`-import resolution, the doc-derived claude-code load table, the
> resident/on-demand profiler, tool-def sniffers (Anthropic / MCP / OpenAI),
> `--fix` for mechanical edits, `explain`, the github/json/markdown/text
> reporters.
>
> **What is explicitly not done: M4 (tokenizer calibration) and M5 (the
> measured-rule evals).** Both require an Anthropic API key and real spend,
> gated behind approval — they are not implied by anything in this repo, and
> nothing here claims otherwise. Every token count today is the
> `o200k_base` ref-tokenizer count, un-banded (`calibration: null` in every
> `Result`); there is no `--tokenizer anthropic:<model>` flag in this
> release (see [SECURITY.md](SECURITY.md) for exactly what does and does
> not make a network call). **chaff ships zero measured rules today.** The
> three candidates (`contradiction.superseded-instruction`,
> `resident.on-demand-knowledge`, `tool.description-collision`) are
> committed as `plannedMeasured: true` registry placeholders — tier
> `heuristic`, **no detector implemented**, they report nothing and gate
> nothing until a committed eval passes the SPEC §8 admission test. See
> `/rules` in the [web demo](#web-demo) for the generated-from-the-registry
> breakdown (id, tier, evidence, claim, fix — every rule, including the
> planned ones' honest not-yet-measured state).

## A real profile, not a mockup

chaff run against the committed [case-study fixture](fixtures/case-study/before) — every number below
is computed at build time by the real analyzer, the same way [chaff-xi.vercel.app](#web-demo)'s hero and
`/case-study` are, and reproducible with `chaff analyze --today 2026-08-09` from that directory:

| | tokens | |
|---|---:|---|
| **RESIDENT** | 5,904 | loads on every turn — 2 files |
| **ON-DEMAND** | 184 | loads only when a path-scoped rule matches — 1 file |
| **DROPPED** | 109 | past MEMORY.md's 200-line read limit — never reaches the model |

![Three horizontal bands, drawn to scale: resident 5,904 ref tokens filled solid, on-demand 184 ref tokens outlined, dropped 109 ref tokens filled amber, against a 0-6,000 token axis.](apps/web/public/diagram/context-bands.svg)

Drawn to scale by a committed, deterministic generator (`scripts/diagram.mjs`) that CI regenerates and
diffs on every push (`pnpm ci:diagram-drift`) — the diagram cannot say something the fixture's real
analysis doesn't.

A scripted Playwright recording of the same idea — paste a file with a broken `@`-import into
`/analyze`, watch the finding appear — is embedded live on [the site](https://chaff-xi.vercel.app); GitHub's
renderer does not autoplay video, so here is the poster frame instead:

![chaff's /analyze page before a recorded run starts](apps/web/public/demo/chaff-poster.png)

## Install

```
npx chaff@1 init      # writes chaff.config.json by discovery
npx chaff@1 analyze   # profile + findings + score for the configured sets
npx chaff@1 explain <ruleId>   # claim, tier, evidence, fix — offline
```

Pre-release: none of the three commands above are on npm yet. The workspace-local equivalent, and a
five-minute walkthrough ending in a real finding, are at [chaff-xi.vercel.app/docs/quickstart](https://chaff-xi.vercel.app/docs/quickstart) — or run it from a clone:

```
git clone https://github.com/jamessuuu/chaff
cd chaff && pnpm install && pnpm --filter chaff build
node packages/chaff/dist/cli/main.js init
node packages/chaff/dist/cli/main.js analyze
```

Or as a GitHub Action, against a config already committed to your repo:

```yaml
- uses: jamessuuu/chaff@v1
  with:
    config: chaff.config.json   # default
    fail-on: enforced           # default (SPEC §7)
    # set: session               # only needed to scope to one named set
```

See [`action.yml`](action.yml) for every input/output; it runs `chaff ci`
(alias for `analyze --reporter=github --fail-on=<level> --summary`), which
prints GitHub Actions annotations with **real file/line/col spans** (chaff
findings carry byte-accurate positions from the markdown parse, SPEC §2 —
unlike a tool whose findings are JSON-path locations into a schema) and a
job-summary table (chaff%, resident tokens, per-tier finding counts)
directly, in one step — no second live pass needed to build the summary.

## Why

Your CLAUDE.md loads on every session. Your tool definitions load on every
turn. Most teams have no idea what that costs, which parts actually change
behavior, and which parts are chaff. Existing "prompt linters" assert; they do
not measure. chaff is built the other way around:

- **A resident-vs-on-demand profiler** — what loads on *every* turn vs. what
  could load only when needed, per file, in tokens that always name their
  tokenizer.
- **Findings with tiers you can trust** — `measured` rules ship a committed,
  reproducible eval demonstrating a behavioral delta; `structural` rules state
  deterministic facts (a broken `@`-import, content past a documented read
  limit); `heuristic` rules are labeled as unproven in every line of output.
- **Zero LLM, zero network** — the same input produces byte-identical output
  on every OS, every run. CI-safe by construction.

**This is a SHARP TOOL — one job, done deterministically, not a flagship
product:** no dashboard, no accounts, no roadmap of adjacent features. It
tells you what's resident, what's on-demand, and which of that is backed by
evidence rather than opinion — nothing else. See Non-goals and Limitations
below for what it deliberately does not attempt.

## The honest rule count

chaff ships **17 rule ids today, zero of them measured.**

| Tier | Evidence | Count | What it means |
|---|---|---|---|
| enforced | structural | 6 | Deterministic facts about the artifact (a broken `@`-import, MEMORY.md past the read limit, a schema/description mismatch). No behavioral claim, so no eval is needed — they fail a build by default. |
| heuristic | unmeasured | 8 | Real, running detectors (duplication, staleness, cache-unfriendly ordering, non-routing-shaped descriptions, narrative sections). Labeled `unmeasured` in every reporter line, excluded from the chaff score, and **never** fail a build by default. |
| heuristic | unmeasured (planned) | 3 | `plannedMeasured: true` registry entries with **no detector implemented at all** — `chaff explain` shows their claim and says so plainly. Their evals are designed (SPEC §8: 3 arms, ≥12-item battery, seeded bootstrap admission test) but **not yet run**; running them costs real API spend and is gated behind approval. If a battery passes, that rule flips to tier `enforced`, evidence `measured`, with the committed run attached. If it fails, the rule goes to the graveyard instead — the count is never padded. |

Until M5 lands, chaff ships structural facts and labeled heuristics only,
and says so on every page and in every reporter line.

## Prior art: Claude Code's `/doctor`

Claude Code's own `/doctor` trim check (v2.1.206+) proposes trims for a
checked-in CLAUDE.md — a genuinely useful, zero-setup tool, named here
honestly rather than pretending chaff is the first thing to look at this
problem.

| | `/doctor` trim check | chaff |
|---|---|---|
| Method | Interactive, model-driven judgment call | Deterministic static analysis, zero LLM |
| Reproducible | No — same file, different session, can propose different trims | Yes — byte-identical output for byte-identical input, every OS, every run |
| Where it runs | Inside a live Claude Code session | CLI, CI (GitHub Action), or a browser tab — same core, three surfaces, proven byte-identical (isomorphism eval) |
| Scope | Claude Code CLAUDE.md only | CLAUDE.md, AGENTS.md, system prompts, skill/subagent files, tool schemas — any harness (`--harness generic` for undocumented ones) |
| Evidence | None produced | Every enforced finding is a committed, machine-checkable fact; measured rules (once M5 lands) ship a reproducible eval artifact behind the claim |

Complementary, not competing: if `/doctor` already works for your workflow,
keep using it alongside chaff's CI gate — one is an interactive nudge inside
a session, the other is a deterministic, artifact-producing gate that runs
the same way for every contributor and every PR.

## Web demo

**[chaff-xi.vercel.app](https://chaff-xi.vercel.app)** — live, static, zero
server functions, generated from this repo (`apps/web`, Next.js 16 App
Router, `output: "export"`). Run it yourself instead:
`pnpm --filter @chaff/web build && node apps/web/scripts/serve-out.mjs`
(then open http://localhost:4173).

- **`/`** — the pitch, the resident-vs-on-demand framing, and the honest
  rule count above, computed live from the registry at build time.
- **`/analyze`** — paste, or drop files or a folder (File System Access API,
  `webkitdirectory` fallback). Runs the identical `chaff/browser` core in a
  Web Worker. **Nothing is uploaded** — verifiable in your own Network tab,
  with a link straight to the one file that runs
  ([SECURITY.md](SECURITY.md#the-browser-only-privacy-claim-and-how-to-verify-it)
  has the full walkthrough). The `o200k_base` tokenizer's rank table —
  the app's largest asset — is dynamically imported *inside the
  Worker*, never in the landing bundle: **~980 KB gzipped (1.94 MB raw)**,
  measured by `pnpm --filter @chaff/web measure:worker` and asserted never
  to be statically referenced by any page.
- **`/rules`** and **`/rules/<id>`** — generated at build time from the
  committed registry, including a graveyard page (empty today — the first
  entry lands the first time an eval fails its admission test) for rules
  that didn't survive measurement.
- **`/case-study`** — chaff run on a real operator's Claude Code context
  (233 lines, resident every session), before → fix → after, receipts
  style. The committed input is a **redacted derivative**, not the real
  file — see the page for what was changed and why, and
  [SECURITY.md](SECURITY.md#the-reverse-threat-your-context-files-are-the-sensitive-input)
  for the general version of that risk.
- **`/docs`** — install, a five-minute quickstart ending in a real finding,
  the resident/on-demand/dropped and chaff% concepts (with the same diagram
  as above), rule tiers, the rule admission pipeline (specified in full,
  not yet run), failure modes and exit codes, and limitations. Written for
  someone who has never seen chaff and is deciding, in about ninety
  seconds, whether it is serious.

## Non-goals

No LLM anywhere in the product — not even an opt-in "explain" tier. No
security or prompt-injection scanning. No rewriting your prose (`--fix`
applies only mechanical, span-local edits). No score without a named
tokenizer. No enforced behavioral rule without a committed eval. No claim
that a measured delta generalizes past the models it was measured on.

## Limitations

- **Static analysis only.** chaff cannot see how your harness actually
  assembles context unless you feed it `--from-instructions-log` (Claude
  Code's `InstructionsLoaded` hook log). Without it, residency is *modeled*
  from documented rules, not observed.
- **Measured deltas don't automatically transfer.** When M5 lands, each
  measured rule's evidence is scoped to the named models and named battery
  it was measured on — a rule admitted on `claude-haiku-4-5` stays labeled
  with that model everywhere it appears, and never generalizes silently to
  a model it wasn't run against.
- **Token counts are ref-tokenizer estimates, unbanded, today.** The design
  (SPEC §3 Decision 5) calls for a per-model calibration band and an opt-in
  `--tokenizer anthropic:<model>` exact mode using Anthropic's free
  `count_tokens` endpoint — that lands at M4 and **is not implemented in
  this release**. Every number in `1.0.0-rc.1` is the `o200k_base` ref-token
  count only.
- **Load classification is doc-derived for `claude-code` and
  declaration-only for everything else.** `--harness generic` never guesses
  what's resident; an undeclared entry prints a note and is treated as
  on-demand.
- **No LLM means no genuine semantic understanding.** chaff matches
  structural shapes (broken imports, near-duplicate shingles, missing
  trigger words), not meaning. **False negatives are expected and
  deliberately preferred over false positives** — a missed contradiction is
  better than a false alarm that trains you to ignore the tool.

## Exit codes

Load-bearing for CI (SPEC §7). `1` vs `3` is deliberate: different owner,
different fix — `1` is a decision for whoever maintains the *context files*
(is this finding real? fix it, or adjust `--ignore`/`--fail-on`); `3` means a
budget the team itself declared has been exceeded.

| Code | Meaning | Who fixes it |
|---|---|---|
| 0 | Clean — no findings at/above the gate. | Nobody — nothing to do. |
| 1 | Findings at/above the gate (`--fail-on`, default `enforced`). | Whoever owns the context file: fix the finding, or `--ignore`/`--fail-on` it deliberately if it's a false positive. |
| 2 | Input/parse failure — a declared entry is missing or unreadable. A partial score is a wrong score, so none is printed. | Whoever owns the config/context files — fix the path or the file. |
| 3 | Resident-token budget exceeded. Distinct from 1 on purpose. | Whoever owns the budget: move content on-demand, or raise the budget deliberately. |
| 4 | Usage/config error (bad flag, invalid config, a budget with no model named, an unknown `--only`/`--ignore` rule id). | Whoever invoked chaff — fix the CLI call or the config. |
| 5 | Internal error — a bug in chaff itself. | chaff's maintainer — please [report it](SECURITY.md#reporting-a-vulnerability). |

## Monorepo

| Package | Purpose |
|---|---|
| `chaff` | The published package: isomorphic core, node loaders, CLI. |
| `@chaff/evidence` | Private eval runner + verifier for measured rules. Never published. Lands at M5. |
| `apps/web` | [chaff-xi.vercel.app](https://chaff-xi.vercel.app) — same core, same Web Worker, nothing uploaded, zero server functions. |

Root [`action.yml`](action.yml) is the published composite GitHub Action
(`uses: jamessuuu/chaff@v1`), not a workspace package.

---

Part of the [Agent James](https://agentjames.vercel.app) portfolio.
Built by James Lorenz Santos. Code MIT; brand assets excluded (see LICENSE).
