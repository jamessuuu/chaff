# AGENTS.md

## Build and test

Run `pnpm install` once, then `pnpm test` before every commit.
Use `pnpm typecheck` when editing types; the CI gate runs it anyway.
Never commit with a failing gate. Fix the gate, not the config.

## Code style

Prefer small modules with one exported concept each.
Use explicit return types on exported functions.
Avoid default exports; named exports keep grep honest.
Keep error messages actionable: say what failed and what to do next.

## Boundaries

Never import filesystem modules inside `src/core`.
Put all I/O in `src/node` and pass materialized data inward.
Treat the JSON reporter output as a public API: never change shape casually.

## Pull requests

Keep PRs under 400 changed lines where possible.
Write the description as: what changed, why, and how it was verified.
Ask for review from the module owner listed in CODEOWNERS.
