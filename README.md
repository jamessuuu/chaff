# chaff

**Deterministic static analysis for agent context files — CLAUDE.md, AGENTS.md,
system prompts, tool definitions. It tells you what your context window pays
for on every turn, and backs every enforced rule with evidence. No LLM in the
analysis path, no network, ever.**

> **Status: pre-release walking skeleton (M1).** The design in
> [docs/SPEC.md](docs/SPEC.md) is approved for v1; implementation is landing
> milestone by milestone. Nothing below claims to work until its milestone's
> tests say so — this README grows only as fast as the receipts do.
>
> What works today: `chaff analyze <file>` (+ `--json`, `--today`, `--fail-on`)
> over a single CLAUDE.md / AGENTS.md / MEMORY.md — resident ref-token count
> (always labeled `o200k_base`; Claude-model bands land at M4), block-HTML-
> comment and MEMORY.md read-limit accounting, and the first two structural
> rules: `import.broken-target` and `memory.index-over-read-limit`. Exit codes
> 0/1/2/4 per SPEC §7. Three golden eval cases, scored by set equality.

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

Until M5, chaff ships structural facts only, and says so.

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
| `apps/web` | Browser demo (same core, Web Worker, nothing uploaded). Lands at M6. |

---

Part of the [Agent James](https://agentjames.vercel.app) portfolio.
Built by James Lorenz Santos. Code MIT; brand assets excluded (see LICENSE).
