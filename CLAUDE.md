# chaff — working agreements

Deterministic static analysis for agent context files. No LLM, no network,
no server. Read `docs/SPEC.md` before changing behavior — it is binding;
this file is the short version for day-to-day work.

## Layout

- `packages/chaff/src/core/` — the pure engine (`analyze`, parse, rules).
  Never add I/O or global state here.
- `packages/chaff/src/node/` and `src/cli/` — filesystem, config discovery,
  the CLI. Keep core isomorphic; put Node-only code here instead.
- `packages/evidence/` — the rule-admission eval runner (SPEC §8).
- `apps/web/` — the static demo. Zero server functions; verify with
  `pnpm ci:zero-functions` before assuming a change is safe to ship.
- `evals/` — golden cases, false-positive suite, determinism and
  isomorphism evals. `evals/cases/<name>/expected.json` pins the exact
  finding set; treat a diff there as a behavior change, not noise.
- `fixtures/` — committed inputs the evals and the case study read. Never
  hand-edit `expected.json` to make a test pass — fix the code, or prove
  the old expectation was wrong and explain why in the commit.

## Rules

Add or change a rule only in `packages/chaff/src/core/rules/registry.ts` —
`chaff explain` and the generated `/rules/<id>` pages render from that one
registry, so a rule described anywhere else has already drifted. State each
new rule's tier honestly: `enforced` only for a deterministic fact with no
behavioral claim; everything else stays `heuristic` until a committed eval
admits it (SPEC §8). Never pad the enforced tier to make the tool look more
capable than its evidence supports.

Prefer false negatives over false positives. A missed finding costs a user
nothing; a false positive on a well-written file breaks their build and
costs their trust. When a detector's contract is ambiguous, narrow the
match and say so in a comment, rather than widen it and hope.

## Before committing

Run the full gate in order: `pnpm typecheck`, `pnpm lint`,
`pnpm test -- --project unit`, `pnpm --filter @chaff/web e2e:smoke`,
`pnpm eval`, `pnpm build`, `pnpm ci:pack-check`. Add `pnpm ci:brand-drift`,
`pnpm ci:diagram-drift`, `pnpm ci:zero-functions`, and `pnpm ci:secret-scan`
when the change touches `apps/web/` or any fixture — `ci:diagram-drift`
regenerates `apps/web/public/diagram/context-bands.svg` from
`fixtures/case-study/before/` and fails on any diff, so a fixture edit that
changes the resident/on-demand/dropped numbers requires `pnpm diagram`
before it commits. Treat a golden-case diff as a signal to investigate,
never as a snapshot to bless without reading it.
