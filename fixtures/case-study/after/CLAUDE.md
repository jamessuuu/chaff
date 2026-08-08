# User notes for Claude Code

## Browser control (operational residue — detail moved on-demand)

Two browser MCP paths exist: `mcp__claude-in-chrome__*` (single-session, the
operator's real Chrome; use for logged-in accounts) and
`mcp__agent-browser__*` (default; multi-session, its own clean profile). Five
root-caused failure modes, their mechanisms, and their fixes are recorded in
`.claude/rules/browser-control-troubleshooting.md` — load it only when
browser tooling actually misbehaves; it never loads on a session that
doesn't touch a browser.

## Cowork doctrine (Claude Desktop agentic workspace - adopted narrowly 2026-07-27)

Cowork does NOT read ~/.claude (no agents/skills/CLAUDE.md/world routing transfer)
and burns tokens fast. It is NOT a second ecosystem - use it only where it beats
Claude Code: polished Office deliverables (xlsx/pptx/docx), GUI document
workflows, and scheduled CLOUD tasks (server-side, the machine can be off).
Primary use = client-facing deliverables for CLIENT WORK; proposals/SOWs for
FREELANCE; PERSONAL sparingly (token economy). Worlds law extends to Cowork: a
session connects ONE world's folders only, the project tracker stays
read-only, outward actions stop at the operator. Skills must be re-added
manually in Cowork's Customize; port only knowledge-work-shaped ones (quality
gate slop check first).

## Secrets on this machine

- The GitHub MCP token is NO LONGER in `~/.claude.json` (2026-08-03). The config
  now reads `${GITHUB_PERSONAL_ACCESS_TOKEN}`; the value lives in the USER
  environment (`[Environment]::SetEnvironmentVariable(..., 'User')`). Verified:
  `${VAR}` expansion DOES work for user-scoped servers in `~/.claude.json`
  (probed with an unset var - Claude Code reported "Missing environment
  variables"), and `claude mcp list` shows github [connected] when the var is
  present.
- FAILURE MODE TO KNOW: when the var is absent, the server still starts and the
  literal `${...}` string is passed through - `claude mcp list` prints a
  `[Warning] Missing environment variables` line and GitHub calls fall back to
  UNAUTHENTICATED rather than failing loudly. Terminals/editor windows opened
  BEFORE the variable was set keep the old (empty) environment until restarted.
- Rotating the token = set the new value in the User environment; nothing in
  `~/.claude.json` needs to change again.
- The config-sync tool never synced `~/.claude.json` (it is not in the include
  list), so the token was never pushed to the config-sync repo - verified,
  not assumed.

## Worlds router (important - read first, route every task)

THREE worlds live on this machine (registry with full details: `~/.claude/WORLDS.md`):

- **CLIENT WORK** = `D:\ClientWork` + anything from the project tracker,
  client sites, internal tools. Constitution: `D:\ClientWork\CLAUDE.md` +
  `ECOSYSTEM.md`; vault `D:\ClientWork\Client Vault`. Client accounts +
  workspace MCP in scope there ONLY. Project tracker READ-ONLY; every deploy
  stops at the operator.
- **FREELANCE** = `D:\Freelance` (contract engagements). Constitution:
  `D:\Freelance\CLAUDE.md`; vault `D:\Freelance\Freelance Vault`. Personal
  accounts, per-client isolation, deploys stop at the operator.
- **PERSONAL** = `C:\Users\<USER>` (side projects, portfolio, samples).
  Personal accounts; vault `Documents\Personal Vault`.

The subscription used for billing bills everything; billing is not a routing
signal. Never mix worlds: no cross-world data, repos, accounts, or client
material. A request spanning worlds is split into one session per world. New
job or client = a NEW world via the `new-world` skill, never bolted onto an
existing one.

## Context freshness (law)

Context capital is the ecosystem's fuel: after material work, update the owning
vault page, the project docs, and auto-memory in the same session (the save/retro
skills, or directly). Agents read vaults FIRST and must find them current; a
session that leaves the vault stale taxes every future session. Cheap freshness
beats expensive rediscovery.

## Agent ecosystem (read these two files before non-trivial work)

1. **`~/.claude/ECOSYSTEM.md`** — the constitution: the three primitives
   (agent = expertise, skill = procedure, tool = capability), the admission
   standard, the eight divisions, the ROUTING TABLE (which orchestration
   pattern fits which problem), cost discipline, the shared artifact
   vocabulary (Brief, Spec, Verdict, Minutes, Ledger entry, Handoff, Lesson),
   and the standing laws. When doctrine conflicts, this file wins.
2. **`~/.claude/REGISTRY.md`** — generated index of every agent and skill with
   what it consumes and produces. Read this to route; open individual charters
   only for the members you actually invoke. Rebuild after adding members:
   `node ~/.claude/tools/build-registry.js`.

Routing discipline: stay solo when a skill covers it (cheapest and usually
best), invoke ONE specialist for single-domain depth, fan out or convene a
board only when the constitution's routing table says so. Never seat a board
whose members share the same priors. Add new members ONLY through the
`agent-forge` skill so the admission standard is enforced.

Live org chart: `C:\Users\<USER>\ecosystem-viewer` (double-click
"Start Ecosystem Viewer.cmd", then localhost:7777) renders divisions, members
and charters straight from disk.

Strategy, research, ledgers and lessons live in the Obsidian vault under
`Documents\Personal Vault\Agent Ecosystem\` (Outcomes Ledger, Cost Ledger,
Groomer Log, Ecosystem Roadmap). Run `retro` after milestones and
`ecosystem-groomer` weekly so the ecosystem improves on its own.

## Projects on this machine

- **Portfolio site** - the portfolio and the ecosystem's proving ground, at
  `C:\Users\<USER>\portfolio-site`, live at the portfolio domain. Read its
  `PROJECT-PROGRESS.md` (what exists) and `CURRENT-TASK.md` (what to do next)
  before acting; where they disagree with the repo, the repo wins. Strategy
  and decisions live in
  `Documents\Personal Vault\Agent Ecosystem\Projects\Portfolio.md`.
  Deploys go through the `C:\Users\<USER>\.release` worktree with
  `npx vercel --prod` - the project has NO git integration, so pushing never
  deploys.

- **Acme Ops has left this world.** It is a FREELANCE engagement now
  (`D:\Freelance\acme-ops`, notes in `D:\Freelance\Freelance Vault`), not a
  personal side project. This section described it as personal and located at
  `C:\Users\<USER>\acme-ops`, which contradicted the world list at the top of
  this same file. Corrected 2026-07-27.
