# chaff — SPEC

**Project:** P2 (SHARP TOOL · static analysis) · **Status:** approved for build · **Date:** 2026-08-08
**Binds to:** PROGRAM.md (constraints + D1–D6), SELECTION.md (P2 guards), research/feasibility.md
(§4, §4.1, §4.2, §5.D, §6, §7), research/director-verdict.md (finalist #2 + its eval plan),
research/market-research.md (§1 pattern 4, §2.D), BRAND-KIT.md, research/naming.md.
**Facts verified live 2026-08-08:** npm `chaff` is unclaimed (registry 404); `gpt-tokenizer` 3.4.0 is
pure JS, MIT, one dependency, ships `o200k_base`; Anthropic `/v1/messages/count_tokens` is **free to
use** with rate limits separate from message creation; Claude Code memory semantics (imports, load
order, HTML-comment stripping, `.claude/rules/` path scoping, MEMORY.md 200-line/25KB cut) from
code.claude.com/docs/en/memory. See Appendix for the load-bearing quotes.

## 1. Goal + non-goals

**Goal.** Deterministic static analysis for agent context files — CLAUDE.md / AGENTS.md / system
prompts / tool definitions / skill and subagent files. Two products in one core: (a) **findings**,
where every enforced rule ships a committed, reproducible eval artifact demonstrating a measured
behavioral delta, and (b) a **resident-vs-on-demand profiler** that answers "what does this context
cost you on *every* turn, and what could load only when needed." Zero LLM in the analysis path, zero
network, zero server functions.

**Non-goals (hard guards).** No LLM anywhere in the product — not even an opt-in "explain this
finding" tier (it would make output non-reproducible and put a key path in a $0 tool). No security or
prompt-injection scanning (that category is saturated; SELECTION.md guard). No rewriting your files:
chaff proposes, `--fix` applies only mechanical, span-local edits, never prose rewrites. No score
without a named tokenizer. No rule in the enforced tier without a committed eval. No claim that a
measured delta generalizes past the models and battery it was measured on.

## 2. Data model

Five artifact kinds. Three are code-adjacent types; two are committed evidence.

**`ContextSet`** — the unit of analysis. A set is the group of files that co-load into one agent turn.
```
ContextSet { id, harness: "claude-code"|"generic", root,
  entries: [ Entry { path, kind, load: "resident"|"on-demand", origin: "config"|"discovered"|"import"|"hook-log",
                     importedBy?, bytes, text } ],
  model?: "claude-opus-5"|…, budget?: { residentTokens?, lines? } }
```
`kind` ∈ `claude-md | agents-md | rule-md | memory-index | memory-topic | skill | subagent | system-prompt | tool-defs | unknown`.

**`Finding`**
```
{ ruleId, tier: "enforced"|"heuristic", evidence: "measured"|"structural"|"unmeasured",
  severity: "high"|"medium"|"low"|"info", message, file, span {startLine,startCol,endLine,endCol,byteStart,byteEnd},
  load: "resident"|"on-demand", tokens: { count, tokenizer },
  fix?: { mechanical: boolean, description, patch? },
  measured?: { runId, model, metric, deltaPct, ci95: [lo,hi], k, items, measuredAt } }
```

**`Result`** — `{ formatVersion: 1, chaffVersion, rulesetVersion, tokenizer, calibration, pricingManifest, analyzedAt, sets: [{ id, profile, findings[], score }] }`. Schema-versioned; the JSON reporter's output *is* the public API and is snapshot-tested.

**Decision 1 — load class is a first-class field, not a derived opinion.** Every entry carries
`load`, and every token number in the product is reported per class. This is the whole profiler. For
the `claude-code` harness the classification is doc-derived and cited per rule (ancestor CLAUDE.md and
`CLAUDE.local.md` = resident; `@`-imports = resident and inlined at launch; `.claude/rules/*.md`
*without* `paths:` frontmatter = resident, *with* `paths:` = on-demand; skill and subagent bodies =
on-demand while their frontmatter `description` is resident; `MEMORY.md` = resident up to the 200-line
/ 25 KB cut, topic files = on-demand; subdirectory CLAUDE.md = on-demand). For `generic`, nothing is
resident unless declared. Guessing is not permitted: an undeclared entry in a `generic` set is
`load: "on-demand"` with a printed note.

**Decision 2 — accounting models what actually loads, not what the file contains.** Block-level HTML
comments are stripped before injection, so chaff excludes them from resident counts (and offers them
as the free place to put maintainer notes). `MEMORY.md` content past the 200-line / 25 KB cut is
counted as **dropped**, not resident, and raises a structural finding. Fenced code blocks and code
spans are excluded from `@`-import resolution. Getting these three right is the difference between a
profiler and a word counter; each is pinned by a fixture.

**Decision 3 — evidence is data, not prose.** `evals/rules/<ruleId>/` holds `eval.config.json`
(pre-registration), `battery/*.json` (items + named deterministic scorers), `runs/<iso>-<model>.json`
(the raw per-observation matrix + usage + hashes), `runs/<iso>-<model>.transcripts.jsonl.gz`, and
`VERDICT.md`. The run file's own verdict field is **advisory**; CI recomputes the admission statistic
from the raw matrix (§8). `tokenizers/calibration.<date>.json` and `pricing.<date>.json` are the two
other committed, dated manifests — no price or ratio is ever a constant in code.

## 3. Input model

**Parsers.** Markdown via `mdast-util-from-markdown` + frontmatter/GFM extensions (pure JS, browser-safe,
gives byte-accurate positions for spans). YAML frontmatter via `yaml`, Zod-parsed per `kind`, unknown
keys tolerated and reported. Tool definitions by **shape sniffing**, never filename: Anthropic
`[{name, description, input_schema}]`, MCP `tools/list` (`{tools:[{name,description,inputSchema,
outputSchema,annotations}]}`), OpenAI `{type:"function",function:{…}}`, and `.mcp.json` server blocks.
Unrecognized JSON is `kind: unknown` and is **skipped with a printed reason** — never silently.

**Set declaration.** `chaff.config.json` is canonical and contains **no executable code** (the web app
parses configs; a JS config would be an RCE surface). `.mjs`/`.ts` are also accepted via dynamic import
for `defineConfig()` ergonomics. Zod-parsed, unknown keys rejected.
```jsonc
{ "harness": "claude-code",
  "sets": {
    "session": { "model": "claude-opus-5",
      "budget": { "residentTokens": 12000, "lines": 200 },
      "entries": [ { "path": "CLAUDE.md" },                       // load inferred by harness rules
                   { "path": ".claude/rules/*.md" },
                   { "path": ".mcp.json", "kind": "tool-defs" },
                   { "path": "docs/api.md", "load": "on-demand" } ] } },
  "ignore": ["stale.version-pin"], "failOn": "enforced", "today": "auto" }
```
`chaff init` writes this by discovery (`CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`, ancestors,
`.claude/rules/**`, `.claude/skills/*/SKILL.md`, `.claude/agents/*.md`, `AGENTS.md`, `.mcp.json`,
`~/.claude/CLAUDE.md` when `--user`). Ancestor walk is documented and bounded to the git root.

**Decision 4 — ground-truth the resident set when the harness will tell you.** Claude Code's
`InstructionsLoaded` hook logs exactly which instruction files loaded and why.
`chaff analyze --from-instructions-log <file>` builds the set from that log instead of from inference,
and prints `origin: hook-log` on every entry. Best-effort: the log shape is pinned by a fixture, and a
shape mismatch degrades to modeled classification **with a warning**, never a wrong number. This is
the honest answer to "how do you know what's resident."

**Decision 5 — the tokenizer is named in every number, and cross-model counts are a band, never a
point.** Default `o200k_base` via `gpt-tokenizer` (pure JS, MIT, identical in Node and browser,
offline, deterministic) reported as **ref tokens**. Claude counts are reported as an interval derived
from `tokenizers/calibration.<date>.json` — per-model ratio mean and p05/p95 measured over a committed
corpus with Anthropic's **free** `count_tokens` endpoint, stored with corpus hash, date, and n. Models
are calibrated in **two generations, never blended**: `pre-4.7` and `4.7+` (Anthropic documents ~30%
more tokens for the same text on 4.7-and-later, "the exact increase depends on the content and
workload shape"). Output reads:

    resident 14,208 ref tok (o200k_base) ≈ 16.9k–18.4k claude-opus-5 [calib 2026-08-08, n=44]

A budget assertion with no model named is a **config error (exit 4)** — the divergence makes an
unqualified budget meaningless. `--tokenizer anthropic:<model>` is an opt-in exact mode using the
user's own key against the free endpoint (never in the browser, never in CI, cached by
`sha256(text)+model` in `.chaff/tokencache.json`). No `chars/4` mode ships: fake precision is worse
than an honest interval.

## 4. Module / boundary map

```
chaff/                                    (pnpm workspace, public repo jamessuuu/chaff)
  packages/chaff/          ← the ONLY npm-published package (v1)
    src/core/    parse | set | tokens | rules/* | profile | score | report   pure, isomorphic, zero I/O
    src/node/    discovery | config-loader | fs | anthropic-tokenizer (opt-in) | hook-log
    src/cli/     commander bin `chaff` — the only place with process.exit / env / cwd
    exports: "." → API + core (node);  "./browser" → core only, no node:* ;  "./rules" → catalog
  packages/evidence/       @chaff/evidence — PRIVATE, never published
    eval-runner (needs a key, run locally, capped)  +  verify (deterministic, $0, runs in CI)
  apps/web/                Next.js 16, ZERO server functions (§11)
  evals/rules/<ruleId>/    committed evidence artifacts (the moat)
  fixtures/cases|clean|case-study/ ; tokenizers/calibration.<date>.json ; pricing.<date>.json
  action.yml               composite GitHub Action at repo root → uses: jamessuuu/chaff@v1
```

**What stays isolated.** `core` never imports `node:*`, never reads a file, never opens a socket: it
consumes a fully-materialized `ContextSet` and returns a `Result`. That boundary is what lets the same
engine run in the CLI, in the GitHub Action, and in a browser Web Worker, with an eval proving all
three emit byte-identical JSON (§12). `packages/evidence` is the only code that may hold an API key,
it is unpublished, and nothing in `packages/chaff` imports it.

## 5. API surface

### CLI (`chaff`, name verified free 2026-08-08)

| Command | Does |
|---|---|
| `chaff analyze [paths…]` | default. profile + findings + score. Paths override the config set. |
| `chaff profile [paths…]` | resident/on-demand accounting only, no findings, no gate |
| `chaff explain <ruleId>` | claim, tier, evidence kind, and for measured rules the committed numbers — offline |
| `chaff init` | writes `chaff.config.json` by discovery |
| `chaff ci` | alias: `analyze --reporter=github --fail-on=enforced --summary` |
| `chaff report <result.json> --format text\|json\|md` | pure reformat |

Flags: `--config`, `--set`, `--harness`, `--from-instructions-log`, `--tokenizer`, `--model`,
`--budget-tokens`, `--fail-on none|enforced|enforced:high|all`, `--only`, `--ignore`, `--fix`
(mechanical only), `--today <ISO>` (pins date-relative rules — required for deterministic fixtures),
`--json`, `--no-color`.

**Programmatic.** `analyze(set: ContextSet, opts): Result` — pure, sync, isomorphic.
`loadSet(root, opts): Promise<ContextSet>` — Node only. `rules`: the catalog with claims and evidence
pointers. No global state, no config discovery inside `analyze`.

**GitHub Action** (`action.yml`, composite): runs `chaff ci`, emits `::error file=,line=,col=::`
annotations on changed lines, writes a job-summary table (score, resident tokens, per-tier counts),
and fails per `fail-on`. Inputs: `config`, `fail-on`, `set`, `version`.

**Web:** `/`, `/analyze`, `/rules`, `/rules/<id>`, `/case-study` — all prerendered, no route handlers,
no middleware, no runtime image optimization. **The app declares zero Serverless and zero Edge
Functions, and CI asserts it from the build output.** No API surface means no WAF rule, no rate
limiter, no Neon, no key, no SSRF surface, and no D2 cost ceiling to design — the abuse-case numbers
are zero by construction (§13).

## 6. Rule model — two tiers, three evidence kinds

The gate axis is **tier**; the honesty axis is **evidence kind**. They are printed separately on
every finding.

- **`measured`** (tier: enforced) — a falsifiable behavioral claim backed by a committed paired eval
  (§8). Format of the claim, mandatory: *"Removing `<pattern>` improves `<metric>` on `<battery>`
  relative to a control edit of equal token size, on `<models>`."*
- **`structural`** (tier: enforced) — a deterministic fact about the artifact that asserts nothing
  about behavior: a broken `@`-import target, an import cycle, depth past four hops, MEMORY.md content
  past the documented read limit, a documented param absent from `inputSchema`, a resident budget
  exceeded, a count claim contradicting its own enumeration. These need no eval because they make no
  behavioral claim, and calling them "heuristics" would be false modesty.
- **`unmeasured`** (tier: heuristic) — a behavioral claim we believe and have not measured. Labeled in
  every reporter, every web page, and the README. Never fails a build by default.

`--fail-on` defaults to `enforced` (= measured ∪ structural).

### v1 catalog (15 rules — the honest count)

**Measured, target 3 at launch (§8 names the batteries).**
`contradiction.superseded-instruction` · `resident.on-demand-knowledge` · `tool.description-collision`.
Fourth candidate if the budget allows: `imperative.conflicting-default` (two "DEFAULT" designations
for the same decision).

**Structural (6).** `import.broken-target` · `import.cycle` · `import.depth-exceeded` (>4 hops) ·
`memory.index-over-read-limit` (content past 200 lines / 25 KB is dropped on load) ·
`tool.schema-description-drift` (params documented but absent from the schema, or the reverse) ·
`budget.resident-exceeded`.

**Heuristic (6+).** `duplication.cross-file` (normalized 5-gram shingle similarity ≥0.8 between two
co-loading resident files) · `duplication.within-file` · `stale.date-reference` (a dated claim older
than `staleAfterDays`, relative to `--today`) · `stale.version-pin` (a pinned build/version string in
prose) · `count.enumeration-mismatch` (prose says "three worlds", the list has four — promoted to
structural once the extractor's false-positive rate is measured on the clean suite) ·
`cache.volatile-before-static` (volatile blocks ahead of the static bulk, defeating prefix caching;
the message quantifies the cost from `pricing.<date>.json` at the 0.1× cache-read multiplier) ·
`skill.description-not-routing-shaped` (a skill/subagent description with no trigger condition — it is
the *only* resident part of a skill) · `structure.narrative-section` (a resident section with zero
imperative sentences).

Every rule's registry entry carries: id, tier, evidence kind, severity, one-sentence claim, rationale
with a citation where one exists, `fix` recipe, and (measured only) `evidenceDir`. `chaff explain`
and `/rules/<id>` render from that single registry — the catalog cannot drift from the docs.

## 7. Output, score, exit codes

```
chaff · set "session" · o200k_base · claude-opus-5 · pricing 2026-08-08

RESIDENT     14,208 ref tok  ≈ 16.9k–18.4k opus-5 [calib 2026-08-08, n=44]
  CLAUDE.md               9,140   (@imports 2,300 · html comments 0 · 231 lines — over the 200-line guide)
  .claude/rules/*.md      1,932   (3 files; 2 could be path-scoped → on-demand)
  skill descriptions ×18  1,900
  tool defs (.mcp.json)   1,236   + 354 tool-use system overhead (sonnet-5, tool_choice auto)
ON-DEMAND    61,400 ref tok across 22 files
DROPPED         820 ref tok  (MEMORY.md past the 200-line read limit — never loads)

CHAFF        3,210 / 14,208 = 22.6%   ← enforced findings only, spans deduped
UNVERIFIED   2,900 ref tok flagged by heuristics (excluded from the score above)
COST         resident context ≈ $0.085 per 1,000 turns uncached, $0.0085 cached [pricing 2026-08-08]
```

**Decision 6 — the chaff percentage, defined so it survives a hostile reading.**
`chaff% = (resident tokens under enforced-finding spans, deduplicated) / (total resident tokens)`,
per set, per named tokenizer. Numerator excludes heuristics entirely; excludes on-demand and dropped
tokens; merges overlapping spans so two rules cannot double-count one byte; and no rule may claim a
span larger than the text it identifies. The absolute numerator is always printed beside the
percentage — a ratio alone is a vanity metric. The README states plainly: *"chaff % is the share of
your always-loaded tokens that chaff can point at a specific, evidence-backed reason to remove. It is
not a quality score, and a 0% file can still be a bad file."* Corollary: `budget.resident-exceeded` is
a SET-LEVEL AGGREGATE assertion ("the total exceeds the budget"), not a claim that any specific span is
removable — it is excluded from the numerator entirely (not point-anchored, not span-anchored), even
though the finding itself still anchors on the largest resident contributor for reporting and still
drives exit code 3. Counting its anchor span would let one aggregate fact claim an entire file as
chaff, which is exactly what "no rule may claim a span larger than the text it identifies" forbids.

**Exit codes:** `0` clean · `1` findings at or above `--fail-on` · `2` input/parse failure (a declared
entry is missing or unparseable) · `3` budget exceeded · `4` usage/config error (including a budget
with no model) · `5` internal. 1 vs 3 is deliberate: different fix, different owner.

**Reporters:** `text` (default; span excerpt, tier badge, and for measured rules a one-line
`measured: +23pp pass rate vs control, k=5, haiku-4-5, 2026-08-08`), `json` (schema-versioned API),
`github` (annotations + job summary), `markdown` (PR comment / case study). SARIF deferred to v1.1.

## 8. The rule admission pipeline (the moat)

**Arms.** Three, per director's plan. `present` — the flagged pattern in place. `removed` — chaff's own
suggested fix applied, and nothing else. `control` — an unrelated edit of **equal token delta (±5%,
verified from recorded counts, not asserted)** elsewhere in the same file. The control is what
separates "this pattern hurts" from "shorter context helps."

**Battery.** ≥12 items per rule, each scored by a **named deterministic scorer** (did the run take the
action the current instruction requires; did it select tool A; did it read the on-demand file rather
than guess). **No LLM judge anywhere in the gate** — house doctrine, and the reason CI can re-derive
the verdict for free.

**Runs.** k≥5 repeats per (arm × item), k≥3 is the admissible floor. Temperature 1.0 — the deployed
condition, not a variance-suppressed one. Primary model **claude-haiku-4-5** (instruction-adherence
effects are most visible there and it is the cheapest honest signal); confirmation run on
**claude-sonnet-5**. A rule admitted on one model is labeled with that model everywhere it appears; we
never generalize past what was measured, and a rule whose effect vanishes on the larger model stays
enforced *with the scope printed* — that divergence is itself a publishable finding.

**Admission test (pre-registered, recomputed by CI).** All four must hold:
1. `removed − control ≥ +0.15` absolute pass rate;
2. the 95% CI of `removed − control` from a **seeded** paired bootstrap over items (10,000 draws,
   fixed seed) excludes 0;
3. sign consistency: `removed ≥ control` on ≥8 of 12 items;
4. direction sanity: `present ≤ removed`.

**Cost, capped, never in CI.** `pnpm eval:rule <id>` runs locally with James's key. Batch API (50%
off) for the full matrix; sync mode with concurrency 4 for iteration. Pre-flight estimate + a running
counter from `usage` on every response, hard abort on `--max-cost-usd` (default **2.00**) and on the
program-wide `EVAL_TOTAL_CAP_USD` (default **25**). Measured shape: 12 items × 3 arms × k=5 = 180
calls ≈ 3k in / 300 out each → **≈$0.41 on Haiku 4.5 batch, ≈$0.81 on Sonnet 5 batch** (≈$1.22 after
the intro price ends 2026-08-31) → **≈$1.25 per rule across both models today**. Four rules ≈ $5 one
off, reruns included. CI never holds a key and never calls a model.

**CI verification — deterministic, $0 (`pnpm verify:evidence`).** For every rule with
`tier: "enforced", evidence: "measured"`:
1. `eval.config.json` exists, Zod-parses, `ruleId` matches the catalog;
2. `configHash` / `batteryHash` recorded in the newest run equal a recomputation over the current
   files (evidence must match the config it claims to test);
3. **the verifier recomputes the admission statistic from the raw observation matrix with the fixed
   bootstrap seed and ignores the run file's own verdict** — the artifact is checked, not trusted;
4. shape gates: exactly 3 arms, items ≥12, k ≥3, control token delta within ±5% of the removed arm;
5. `startedAt > preRegisteredAt`;
6. staleness: a run older than `maxEvidenceAgeDays` (365) or naming a model absent from
   `pricing.<date>.json` **fails the build** with "re-run or demote" — silent decay is the failure
   mode this whole design exists to prevent;
7. orphan check both ways: no enforced-measured rule without a directory, no directory without a rule;
8. every measured finding in the golden-set output carries a populated `measured` block (snapshot).

**Graduation and demotion.** heuristic → enforced: PR 1 commits `eval.config.json` + battery
(pre-registration, merged before any run); PR 2 commits `runs/` + `VERDICT.md` and flips the tier.
**A failed run is committed too**, and the rule appears in `docs/rules/graveyard.md` — "rules we
believed and could not measure" is the single most credible page on the site and costs nothing.
enforced → heuristic happens the same way, dated, with the failing run kept.

**Honest v1 reality.** Three enforced-measured rules at launch, four if the fourth battery lands.
The batteries are the work, not the runner: budget one focused day per rule. The README headline is
the honest one: *"3 of 15 rules are measured. 6 are structural facts. 6 are labeled heuristics that
say so in every line of output. We would rather ship 3 measured rules than 15 asserted ones."*
If a battery fails, the launch number drops and the graveyard grows — the number is never padded.

## 9. Failure contracts (the ugly paths)

| Situation | Contract |
|---|---|
| A declared entry is missing / unreadable | exit 2, no score printed. A partial score is a wrong score. |
| A glob matches nothing | warning + the pattern echoed; not an error (empty `.claude/rules/` is normal) |
| Unparseable markdown / invalid YAML frontmatter | that entry is `kind: unknown`, excluded from the score denominator, listed under "not analyzed" with the reason |
| Unrecognized JSON shape in a `tool-defs` entry | skipped with the sniffer's reason printed; never guessed |
| `@`-import target missing / cycle / >4 hops | `import.*` structural finding; the cycle is broken at first repeat; each file counted once |
| Import inside a code span or fenced block | **not** an import (matches the documented behavior); pinned by fixture both ways |
| External import (resolves outside the root) | resolved, but marked `external: true` and counted separately — Claude Code gates these behind an approval dialog, so they may not actually be resident |
| Date-relative rule with no `--today` | uses system date and **prints it**; fixtures always pin `--today` |
| Calibration manifest missing the requested model | the band is omitted, ref tokens still print, warning names the manifest date. Never extrapolate a ratio. |
| `--tokenizer anthropic` without a key / offline / rate-limited | falls back to `o200k_base` **with a printed downgrade line and a non-zero warning count**; never a silent substitution |
| Set exceeds 5 MB or 500 entries | hard stop, exit 4 (this is a context set, not a codebase) |
| Browser: file too large for the Worker | per-file 2 MB cap, message names the file; the page never freezes the main thread |
| Hobby blackout / Functions paused | nothing to pause — the app has zero functions; every page is prerendered and `/analyze` runs in the visitor's browser |
| Same input, different OS (CRLF/BOM/path separators) | identical findings and identical byte offsets after normalization; pinned by the determinism eval |
| A measured rule's evidence goes stale | CI fails (§8.6). The tool never silently keeps claiming a delta it can no longer support. |

**Cost safety (D2).** The product makes **zero model calls** at any traffic level and has **zero
server functions**, so the abuse-case numbers are zero and there is no ceiling to enforce. The repo's
*eval tooling* is the only key path: local-only, per-run and program-wide USD caps, never in CI. The
README states this in one line rather than claiming a rate limiter that doesn't exist.

## 10. Web demo + case study

`/analyze` — paste, or drop files/a folder (File System Access API, `webkitdirectory` fallback). Runs
the **same** `chaff/browser` core in a Web Worker. Nothing is uploaded; the claim is verifiable in the
visitor's own Network tab and the page says so with a link to the line of code. The `o200k_base` rank
table is the app's largest asset and is **dynamically imported inside the Worker**, never in the
landing bundle (measure the gzipped size at M6 and publish it in the README). Set-level analysis is
supported: dropping a folder reproduces the CLI's resident/on-demand split.

`/rules` and `/rules/<id>` — generated at build time **from the committed registry and evidence JSON**,
so a page cannot claim a delta the artifact doesn't contain. Includes the graveyard.

`/case-study` — chaff run on the real `~/.claude/CLAUDE.md` (233 lines, resident on every session on
this machine), before → fix → after, receipts style. The findings that page will carry, named now
because they are why this project exists:
- **~110 lines of Chrome/Agent-Browser failure-mode archaeology** (mechanisms, root causes, verified-N-of-3 notes) resident on every turn, when the operational residue is one line plus a path-scoped rule → `resident.on-demand-knowledge`, the flagship measured rule, demonstrated on the file that inspired it.
- **A self-documenting append-instead-of-correct scar:** the Nadela Ops entry keeps the superseded claim resident alongside its correction ("This section described it as personal… Corrected 2026-07-27") → `contradiction.superseded-instruction`.
- **Two DEFAULT designations for browser tooling** — "use them freely" (Claude in Chrome) vs "`mcp__agent-browser__*` (DEFAULT)" → `imperative.conflicting-default`.
- **Worlds doctrine restated in three places** (router section, Cowork paragraph, projects section) → `duplication.cross-file`.
- **Pinned build/version and count claims** ("2.1.220", "4-6 workspaces", "five projects") → `stale.*`.
- The 200-line vendor guidance, exceeded by 33 lines, with the exact token cost per 1,000 turns.

The before/after files are committed under `fixtures/case-study/` so anyone can reproduce with
`npx chaff analyze`, and the fix is actually applied to the live file in the same session (context-
freshness law). **Acceptance gate:** James reviews the committed copies for machine-specific paths
before the repo goes public, and a `secret-scan` over `fixtures/**` runs in CI.

**Prior art, named honestly in the README (a reviewer will find it).** Claude Code's own `/doctor`
trim check (v2.1.206+) proposes trims for a checked-in CLAUDE.md. It is interactive, model-driven,
unmeasured, Claude-Code-only, and produces no artifact. chaff is deterministic, CI-integrable, covers
AGENTS.md and tool schemas, and ships the eval behind each enforced rule. Complementary, stated as
such, with a link.

## 11. Eval / golden set (CI stage 5, $0)

- **`fixtures/cases/<case>/`** — an input set plus `expected.json`: the **exact** set of finding ids,
  tiers, and spans. Scoring is set equality, so a false positive fails the case. **Bar: 100% exact
  match, ≥40 cases**, covering every rule positively and at least one near-miss negative per rule.
- **False-positive suite** — ≥10 well-written real-shaped sets (a good AGENTS.md, a clean skill, a
  valid MCP tools list, a 40-line CLAUDE.md): **zero enforced findings**; heuristic counts are
  snapshotted so growth is visible in the diff.
- **Determinism eval** — CRLF/LF, BOM, entry-order shuffle, Windows/POSIX paths → byte-identical
  canonical `Result` JSON with `--today` pinned.
- **Isomorphism eval** — the browser build and the Node build produce byte-identical JSON over the
  entire corpus. Load-bearing: the demo is a product surface, not a toy.
- **Tokenizer-honesty eval** — every reporter output containing a token number must name a tokenizer
  (regex assertion over golden snapshots); a Claude-model number must carry a band and a calibration
  date.
- **Evidence verification** — §8, deterministic, $0.
- **Dogfood gate** — `chaff analyze` on the repo's own context set with `--fail-on enforced` must exit 0.
- **Zero-functions gate** — CI asserts the built web app declares no Serverless/Edge Functions.

CI: `typecheck → lint → unit → e2e:smoke → eval`. README badge carries the case count and pass rate,
reproducible from a clean clone with `pnpm eval`.

## 12. Acceptance criteria

**Brand (BRAND-KIT).** `public/brand/` chip-mark set; 16px chip-mark favicon; footer on every page
(chip mark + "Built by James Lorenz Santos" + agentjames.vercel.app + repo link); README lockup header
+ "Part of the Agent James portfolio"; deterministic `scripts/brand.mjs` (no `Math.random`, no
webfont, 64px grid) generating the **chaff glyph: a horizontal ink rule as the sieve line, four solid
ink squares resting on it (the grain that stays), and three small fragments lifting off to the upper
right with the topmost in AMBER (the chaff being carried away)**; build-time OG image in
PAPER/INK/AMBER. MIT code license with the `public/brand` carve-out. **No hire-me CTA anywhere (D1).**

**Feasibility §4.2.** (1) Zod at every boundary — config, JSON tool defs, hook log, `Result` reads.
(2) No unauthenticated write path — there is no write path and no server. (3) Rate limiting: **N/A,
reason printed** — zero functions, zero routes. (4)+(8) Cost ceiling and LLM failure-mode table:
**N/A in the product** (no model call exists); the eval tooling's caps are documented in §8 instead.
(5) Typed error taxonomy (`ENTRY_UNREADABLE`, `SET_TOO_LARGE`, `BUDGET_MODEL_MISSING`,
`CALIBRATION_MISSING`, `TOKENIZER_DOWNGRADED`, `CONFIG_INVALID`), no stack traces to the user.
(6) Observability: **N/A, vacuous — nothing runs server-side**; stated rather than faked.
(7) Migrations: no database; `formatVersion` migrations for `Result`/config live in
`src/core/migrations/00N-*.ts`, forward-only. (9) **SECURITY.md**: the browser-only privacy claim and
how to verify it; the no-executable-config decision; the reverse threat — *your CLAUDE.md may contain
proprietary or personal detail, so review before pasting a `--json` result into an issue*; disclosure
contact.

**Honest limitations (README, required).** Static analysis only — chaff cannot see how your harness
actually assembles context unless you feed it `--from-instructions-log`. Measured deltas were measured
on named models and named batteries and may not transfer. Token counts are ref-tokenizer estimates
with a calibration band unless you opt into exact mode. Load classification is doc-derived for
`claude-code` and declaration-only for everything else. No LLM means genuine semantic contradiction
detection is out of reach: chaff matches structural shapes, so **false negatives are expected and
deliberately preferred over false positives**.

## 13. Build order (each milestone ends on a green five-stage CI commit)

| M | Deliverable | Green gate |
|---|---|---|
| **M0** | Workspace, TS strict + `noUncheckedIndexedAccess`, ESLint 9, Vitest 4, Playwright, 5-stage CI, brand assets, SECURITY.md, static `/` deployed | CI green; `/` live; zero-functions gate green |
| **M1** | **Walking skeleton:** markdown parse → resident ref-token count for one CLAUDE.md → 2 structural rules → text reporter → exit codes | `chaff analyze CLAUDE.md` prints a tokenizer-named number and one finding; 3 golden cases pass |
| **M2** | Context sets, config loader, discovery, `@`-import resolution (code-span/fence exclusion, depth 4, cycles), load classification, HTML-comment + MEMORY.md-cut accounting, `--from-instructions-log`, profiler output, json reporter | profile output for a fixture set matches a hand-computed expectation to the token; import edge fixtures green |
| **M3** | Full rule engine: 6 structural + 6 heuristic, tool-def sniffers, spans, `--fix` (mechanical), `explain`, github reporter, golden set ≥40, FP suite, determinism eval | 100% exact-match bar; zero enforced findings on the clean suite |
| **M4** | Tokenizer honesty: calibration harness (free `count_tokens`), committed `calibration.<date>.json` (n≥40, both generations), `pricing.<date>.json`, cost line, budget assertions, exit 3 | tokenizer-honesty eval green; band printed for opus-5 and a 4.7+ model; budget-without-model exits 4 |
| **M5** | **THE MOAT:** eval runner (arms, batteries, seeded bootstrap, cost caps, batch), 3 measured rules with committed evidence, `verify:evidence` in CI, graveyard page | 3 rules pass the recomputed admission test; a deliberately-corrupted evidence file fails CI; a stale-dated run fails CI |
| **M6** | Web: `/analyze` in a Web Worker, isomorphism eval, `/rules/<id>` generated from artifacts, Playwright smoke | isomorphism eval byte-identical; blackout render test green; Network tab empty during an analysis (verified in a real browser) |
| **M7** | Case study on the real `~/.claude/CLAUDE.md` (+ fix applied), README with the honest rule counts and the `/doctor` positioning, `chaff@1.0.0` publish, `action.yml`, portfolio entry | `npx chaff@1 analyze` works from a clean dir; the Action runs green in a scratch consumer repo; case-study numbers reproduce from committed fixtures |

**Cut line.** M0–M5 plus a static `/` is the complete, honest, publishable tool — **M5 is not
cuttable**: without measured rules chaff is exactly the "regex bag with severity labels" the SELECTION
guard forbids, and the program should ship nothing rather than ship that. If the program slips, cut in
this order: the GitHub Action → `/analyze` folder-drop (keep single-paste) → the fourth measured rule.
The case study is cheap and is the shareable artifact; keep it.

## 14. Open questions (deferred to the main session / James)

1. **Which measured rules survive their evals.** Three are budgeted; the batteries decide. If only two
   pass, the README says two and the third goes in the graveyard. **Never pad the enforced tier.**
2. **Committing the real `~/.claude/CLAUDE.md` before/after** — James reviews for machine-specific
   paths and personal detail before the repo is public (§10 gate).
3. **npm `chaff` at publish time** — free on 2026-08-08; re-check at `M7`. Fallback `@jamessuuu/chaff`
   with the `chaff` bin name unchanged.
4. **`--tokenizer anthropic:<model>` in v1** — recommended yes for the CLI (free endpoint, opt-in,
   off by default); cut to v1.1 if M4 runs long.
5. **Harness profiles beyond `claude-code`** — Cursor/Windsurf/Cline load semantics are not documented
   well enough to model honestly. v1 ships `generic` (declaration-only). Add a profile only with a
   citation.
6. **Publishing `@chaff/evidence`** — deferred; the methodology is the artifact, the runner is repo
   plumbing. Revisit only if someone asks to run the pipeline on their own rules.
7. **Domain `chaff.dev`** — optional; `*.vercel.app` is the default (D1 unaffected).

---

## Appendix — verification notes (2026-08-08)

- **npm `chaff`:** `registry.npmjs.org/chaff` → HTTP 404. Unclaimed.
- **`gpt-tokenizer` 3.4.0:** pure JS/TS, no WASM or native bindings, MIT, one runtime dep (`rfc4648`),
  encodings include `o200k_base` (since 2.2.0) and `cl100k_base`.
- **Token counting (platform.claude.com/docs/en/docs/build-with-claude/token-counting):** *"Token
  counting is **free to use**"*, with RPM limits separate from message creation (2,000 RPM at Start).
  *"Claude 4.7 and later models … use a newer tokenizer. The same input text produces approximately 30
  percent more tokens than on earlier models. The exact increase depends on the content and workload
  shape. Recount prompts against the model you plan to use rather than reusing counts measured against
  earlier models."* This is why calibration is banded, two-generation, and dated — and why the free
  endpoint makes exact mode affordable at $0.
- **Claude Code memory (code.claude.com/docs/en/memory), the load-bearing facts behind §2–§3:**
  `@path/to/import`, relative and absolute, *"maximum depth of four hops"*; *"Import parsing skips
  Markdown code spans and fenced code blocks"*; *"Block-level HTML comments … are stripped before the
  content is injected into Claude's context"* (comments inside code blocks are preserved); ancestor
  CLAUDE.md/CLAUDE.local.md *"loaded in full at launch"*, subdirectory files *"load on demand"*;
  `.claude/rules/*.md` without `paths:` frontmatter load every session, with `paths:` only when
  matching files are read; MEMORY.md *"first 200 lines … or the first 25KB, whichever comes first"* is
  loaded, *"everything past the limit is dropped on the next load"*, and frontmatter/HTML comments are
  stripped before that measurement; *"target under 200 lines per CLAUDE.md file. Longer files consume
  more context and reduce adherence"*; *"If two rules contradict each other, Claude may pick one
  arbitrarily"* (plausibility for the contradiction rule — the eval, not the doc, is what admits it);
  the `InstructionsLoaded` hook *"log[s] exactly which instruction files are loaded, when they load,
  and why"* (Decision 4); `/doctor`'s trim check exists since v2.1.206 (prior art, §10).
- **Pricing/overheads used in §7–§8** are from feasibility §6 (verified 2026-08-08) and are read from
  `pricing.<date>.json` at runtime, never from constants — Sonnet 5 intro pricing ends **2026-08-31**.
