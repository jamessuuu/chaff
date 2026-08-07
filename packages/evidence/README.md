# @chaff/evidence

**Empty skeleton — this package lands at M5** (SPEC §8, §13).

It will contain the two halves of the rule admission pipeline:

- **eval-runner** — runs the three-arm paired evals (`present` / `removed` /
  `control`) that admit a rule into the measured tier. Needs an API key, runs
  locally only, hard-capped per run and program-wide. Never runs in CI.
- **verify** — the deterministic, $0 verifier CI runs on every push: recomputes
  the admission statistic from the committed raw observation matrix with the
  fixed bootstrap seed, ignoring the run file's own verdict.

This package is `private: true`, is never published, and nothing in the
published `chaff` package imports it. It is the only code in this repository
permitted to hold an API key (SPEC §4).
