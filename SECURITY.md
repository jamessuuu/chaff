# Security

> **Pre-release status.** chaff is under active build (M0–M1 of the milestone
> plan in [docs/SPEC.md](docs/SPEC.md) §13). This document is a stub with the
> committed threat topics as headings; each section is filled in at the
> milestone that ships the surface it describes. The principles are already
> binding on the code being written.

## Browser-only privacy claim — lands at M6

The web demo (`/analyze`) will run the same isomorphic core in a Web Worker in
the visitor's browser. Nothing is uploaded; there are zero server functions and
zero API routes by construction. This section will document how to verify that
claim yourself (Network tab during an analysis, plus a link to the line of
code), once the demo exists.

## No executable config — lands at M2

`chaff.config.json` is canonical and contains no executable code — the web app
parses configs, and a JS config would be an RCE surface. `.mjs`/`.ts` configs
are accepted via dynamic import for CLI ergonomics only, never in the browser.
This section will document the boundary once the config loader ships.

## The reverse threat: your context files are the sensitive input — lands at M7

chaff's input is your CLAUDE.md, AGENTS.md, and tool definitions. Those files
may contain proprietary detail, personal paths, or internal names. Review a
`--json` result before pasting it into a public issue. This section will carry
the full guidance (and the CI secret-scan over committed fixtures) when the
case study and publish land.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on this repository
(Security → Report a vulnerability). Please do not open public issues for
security reports.
