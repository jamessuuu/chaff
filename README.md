# chaff

**Deterministic static analysis for agent context files — CLAUDE.md, AGENTS.md,
system prompts, tool definitions. It tells you what your context window pays
for on every turn, and backs every enforced rule with evidence. No LLM in the
analysis path, no network, ever.**

> **Status: pre-release, M6 of 7 landed.** The design in
> [docs/SPEC.md](docs/SPEC.md) is approved for v1; implementation lands
> milestone by milestone, and nothing below claims to work until its
> milestone's tests say so — this README grows only as fast as the receipts
> do.
>
> **What works today (M0–M3, M6):** the full v1 rule engine — 6 structural
> rules (enforced, no eval needed) and 8 heuristics (labeled `unmeasured` in
> every line of output, never fail a build by default) — running identically
> from the CLI, the isomorphic core, and a browser Web Worker (see
> [apps/web](apps/web), the [live demo](#web-demo)). Context sets,
> `@`-import resolution, the doc-derived claude-code load table, the
> resident/on-demand profiler, tool-def sniffers (Anthropic / MCP / OpenAI),
> `--fix` for mechanical edits, `explain`, the github/json/markdown/text
> reporters. 261 tests across unit + eval, including a byte-identical
> isomorphism eval between the Node and browser builds.
>
> **What is explicitly not done: M4 (tokenizer calibration) and M5 (the
> measured-rule evals).** Both require an Anthropic API key and real spend,
> gated behind approval — they are not implied by anything in this repo.
> **chaff ships zero measured rules today.** The three candidates
> (`contradiction.superseded-instruction`, `resident.on-demand-knowledge`,
> `tool.description-collision`) are committed as `plannedMeasured: true`
> placeholders: tier `heuristic`, no detector, they report nothing and gate
> nothing until a committed eval passes the SPEC §8 admission test. See
> `/rules` in the [web demo](#web-demo) for the generated-from-the-registry
> breakdown (id, tier, evidence, claim, fix — every rule, including the
> planned ones' honest not-yet-measured state).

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

## The honest launch plan

The measured tier — paired evals with committed evidence artifacts behind
every enforced behavioral rule — lands at **M5**. The launch headline this
README will carry, per [SPEC §8](docs/SPEC.md):

> "3 of 15 rules are measured. 6 are structural facts. 6 are labeled
> heuristics that say so in every line of output. We would rather ship 3
> measured rules than 15 asserted ones."

Until M5, chaff ships structural facts and labeled heuristics only, and says
so on every page and in every reporter line.

## Web demo

**chaff.vercel.app** (not yet deployed as of this commit — `apps/web` is
built, gated behind its own review before it goes live) — static, zero
server functions, generated from this repo (`apps/web`, Next.js 16 App
Router, `output: "export"`). Run it yourself today:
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
  the app's single largest asset — is dynamically imported *inside the
  Worker*, never in the landing bundle: **~980 KB gzipped (1.94 MB raw)**,
  measured by `pnpm --filter @chaff/web measure:worker` and asserted never
  to be statically referenced by any page.
- **`/rules`** and **`/rules/<id>`** — generated at build time from the
  committed registry, including a graveyard page (empty today — the first
  entry lands the first time an eval fails its admission test) for rules
  that didn't survive measurement.
- **`/case-study`** — chaff run on a real operator's Claude Code context
  (231 lines, resident every session), before → fix → after, receipts
  style. The committed input is a **redacted derivative**, not the real
  file — see the page for what was changed and why, and
  [SECURITY.md](SECURITY.md#the-reverse-threat-your-context-files-are-the-sensitive-input)
  for the general version of that risk.

**Prior art.** Claude Code's own `/doctor` trim check (v2.1.206+) proposes
trims for a checked-in CLAUDE.md. It is interactive, model-driven,
unmeasured, Claude-Code-only, and produces no artifact. chaff is
deterministic, CI-integrable, covers AGENTS.md and tool schemas, and ships
(or, honestly, today, has specified and not yet run) the eval behind each
enforced *behavioral* rule. Complementary tools, not competitors — if
`/doctor` already works for your workflow, keep using it alongside chaff's
CI gate.

## Non-goals

No LLM anywhere in the product — not even an opt-in "explain" tier. No
security or prompt-injection scanning. No rewriting your prose (`--fix`
applies only mechanical, span-local edits). No score without a named
tokenizer. No enforced behavioral rule without a committed eval. No claim
that a measured delta generalizes past the models it was measured on.

## Monorepo

| Package | Purpose |
|---|---|
| `chaff` | The published package: isomorphic core, node loaders, CLI. |
| `@chaff/evidence` | Private eval runner + verifier for measured rules. Never published. Lands at M5. |
| `apps/web` | [chaff.vercel.app](https://chaff.vercel.app) — same core, same Web Worker, nothing uploaded, zero server functions. |

---

Part of the [Agent James](https://agentjames.vercel.app) portfolio.
Built by James Lorenz Santos. Code MIT; brand assets excluded (see LICENSE).
