# User notes for Claude Code

## Claude in Chrome (browser control - keep it always working)

Enabled by default on this machine (`claudeInChromeDefaultEnabled: true`) - every
NEW session gets the `mcp__claude-in-chrome__*` tools; use them freely for testing,
verifying outputs, and automations. Facts that prevent re-debugging (2026-07-27):

- Tools load at SESSION START. An old session can never gain them - open a fresh
  session instead of fighting it.
- The native host spawns only when a session does browser work - a missing
  `chrome-native-host.exe` process is normal at idle, not breakage.
- Known failure mode #1: a ZOMBIE host (orphaned when Chrome died) holds the
  `claude-mcp-browser-bridge` pipe and blocks all pairing. McpHealth kills
  zombies automatically every 5 min; manual fix = kill `chrome-native-host.exe`
  when Chrome isn't running.
- Known failure mode #2 (root-caused 2026-07-29, mechanism fully mapped same
  day): a STALE host holding the pipe blocks pairing while looking healthy.
  The full mechanism: TWO host binaries are registered for the same extension
  (Claude Desktop's `chrome-native-host.exe` AND Claude Code's
  `claude.exe --chrome-native-host`), both trying to create the single
  per-user pipe `\\.\pipe\claude-mcp-browser-bridge-<user>`. When instances
  race (extension reconnect + session start, system wake), the loser DIES
  SILENTLY (host log: "Creating Windows named pipe:" with no success line)
  and the winner can hold the pipe with a DEFUNCT extension binding - a pipe
  that answers but a bridge that's dead. FIXED at the root (2026-07-29,
  second pass): a `SessionStart` hook in `~/.claude/settings.json` runs
  `~/.claude/tools/clear-chrome-bridge.ps1` (now kills BOTH binaries) 1-2s
  before pairing on EVERY launch path - typed claude, VSCode auto-tasks,
  Control, workbench resume, scheduled tasks (verified: hook log entry
  precedes pairing; a deliberately-planted stale host was killed pre-pairing
  3/3 times). The shell-profile `claude` wrappers remain as redundant
  belt-and-suspenders. Safe for concurrent paired sessions: pairing is
  start-only but host connections are per-action - paired sessions respawn a
  host on their next browser call (verified live). McpHealth's 5-min zombie
  kill + 12h age backstop remain as ambient cleanup.
- HARD RULE - one session at a time owns the browser (official, docs
  chrome.md): the bridge is a singleton pipe; docs say "close any other
  Claude Code sessions that might be using Chrome". With several sessions
  open, only one has working browser control - that is contention, not
  breakage. Protocol: start a fresh session for browser-heavy work (the
  SessionStart hook guarantees it can pair); mid-session drops (extension
  service worker idling) are fixed with `/chrome` -> "Reconnect extension" -
  that works for sessions that STARTED with the tools, never for sessions
  that started without them.

## Agent Browser (multi-session browser control - built 2026-07-29)

The answer to the one-session ceiling: a SHARED, VISIBLE Chrome window with
its own clean profile (`~/.agent-chrome`), CDP on 127.0.0.1:9222, exposed to
EVERY session as the `agent-browser` MCP server (`mcp__agent-browser__*`
tools, Playwright MCP + --cdp-endpoint). Each session works in its own tab
of the same window; the operator watches everything live; N sessions concurrently.
Auto-heals: the MCP launcher (`~/.claude/tools/agent-browser-mcp.cmd`) runs
`ensure-agent-chrome.ps1` first, which starts the browser if it's not up.

Routing rule for browser work:
- `mcp__agent-browser__*` (DEFAULT) - testing, verifying deployed sites,
  screenshots, form-filling on non-personal sites; works in every session
  simultaneously.
- `mcp__claude-in-chrome__*` (EXCEPTION) - only when the task needs the
  operator's REAL Chrome (logged-in accounts, cookies, open tabs); one
  session at a time owns it, per the hard rule above.
- SECURITY: the Agent Browser profile stays logged OUT of personal accounts.
  Never sign into the operator's accounts there - if a task needs a logged-in
  session, that's Claude in Chrome territory (or ask first).
- Known failure mode #5 (root-caused + FIXED 2026-08-03): blank `about:blank`
  Chrome windows kept appearing unprompted. Cause: `agent-browser-mcp.cmd`
  called `ensure-agent-chrome.ps1` at MCP-SERVER SPAWN, and with
  `ENABLE_TOOL_SEARCH=false` (mode #3's fix) MCP servers load eagerly - so
  EVERY session start opened a headed browser whether or not it ever browsed.
  WorkbenchStartup resumes several workspaces at logon, producing several
  blank windows in a short window. Two amplifiers: (a) burst-started
  sessions RACED - all saw the port down, all launched, and the losers'
  Chromes just threw extra blank windows at the winner's profile; (b) when a
  Chrome owned the profile but CDP was unreachable, relaunching could never
  fix it (`--remote-debugging-port` only applies to a profile's FIRST
  instance) so each attempt added another dead window. FIX: launch is now
  LAZY - the cmd no longer starts Chrome; a `PreToolUse` hook on
  `mcp__agent-browser__.*` in `settings.json` starts it on demand, so the
  window appears only when an agent actually browses. The script now also
  takes a `Local\AgentChromeLaunch` mutex (double-checked) and kills stale
  profile-owners before relaunching. Verified: 4 concurrent launchers => 1
  process / 1 tab; planted stale instance => killed and recovered. If blank
  windows ever return, check that the cmd still has no ensure call and that
  the PreToolUse hook survived a settings edit.
- Known failure mode #3 (root-caused 2026-07-29, distinct from #1/#2 - NOT a
  pairing problem): Claude Code's deferred-tools feature (tool search) defers
  ALL MCP tools behind a `ToolSearch` tool, and in some contexts (observed
  with the just-released Fable 5 model on 2.1.220) ToolSearch itself is "not
  enabled in this context" - leaving EVERY MCP tool unreachable (Chrome,
  project trackers, source control, Playwright, all of them) even though
  `/mcp` shows the servers connected. Signature: clean pipe, no stale host,
  extension paired, yet zero `mcp__*` tools AND no ToolSearch. FIXED at the
  root: `"env": {"ENABLE_TOOL_SEARCH": "false"}` in `~/.claude/settings.json`
  forces "standard" (eager) tool loading for every session,
  launch-path-independent (verified against the 2.1.220 binary: values
  0/false/no/off select standard mode). If MCP tools ever vanish wholesale
  again, check that env block is still set and that a Claude Code update
  hasn't renamed the variable. This setting trades a little session context
  for determinism; revisit only if the MCP tool count grows enough that
  eager loading hurts.
- Known failure mode #4 (root-caused 2026-07-29, and the REAL cause of the
  "restricted toolset" session that mode #3 was blamed for): a BRIDGED/CHILD
  session (claude.ai/code bridge) gets a restricted toolset with ZERO MCP
  tools - Chrome, project trackers, source control, all of them - plus no
  WebFetch/WebSearch/TodoWrite and no ToolSearch. The #3 env fix does NOT
  help here (verified: `ENABLE_TOOL_SEARCH=false` was applied in-session and
  tools were still absent, while a parallel plain-terminal session had Chrome
  tools working fine). Detection from inside the session:
  `env | grep CLAUDE_CODE_CHILD_SESSION` - if it prints `=1` (and/or a
  `CLAUDE_CODE_BRIDGE_SESSION_ID` is set), MCP tools will NEVER attach in
  that session. Fix: none in-session - do MCP-dependent work from a plain
  locally-launched `claude` terminal session. When diagnosing missing MCP
  tools, check this env var FIRST; it is cheaper than every other check.
  Corollary (burned 2026-07-29): child processes spawned FROM a bridged
  session INHERIT `CLAUDE_CODE_CHILD_SESSION=1` - so any test/probe claude
  session it launches is also toolless and behaves abnormally. Never test
  Chrome pairing from inside a bridged session; the harness poisons itself.
- New machine setup: install the "Claude in Chrome" extension, then run
  `/chrome` -> "Enabled by default" once (the setting lives in `.claude.json`,
  which does NOT sync between machines). Also port the `SessionStart` hook
  block in `settings.json` + `clear-chrome-bridge.ps1` (failure mode #2; the
  shell-profile `claude` wrappers are optional backup), and the
  `ENABLE_TOOL_SEARCH=false` env block in `settings.json` (failure mode #3).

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
