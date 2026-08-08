---
paths:
  - "**/*chrome*"
  - "**/*browser*"
---

# Browser control troubleshooting (on-demand — loads only for browser work)

## Claude in Chrome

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
  per-user pipe (`claude-mcp-browser-bridge-<user>`). When instances race
  (extension reconnect + session start, system wake), the loser DIES SILENTLY
  (host log: "Creating Windows named pipe:" with no success line) and the
  winner can hold the pipe with a DEFUNCT extension binding - a pipe that
  answers but a bridge that's dead. FIXED at the root (2026-07-29, second
  pass): a `SessionStart` hook in `~/.claude/settings.json` runs
  `~/.claude/tools/clear-chrome-bridge.ps1` (now kills BOTH binaries) 1-2s
  before pairing on EVERY launch path - typed claude, editor auto-tasks,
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
its own clean profile (path `.agent-chrome` under the home directory), CDP on
the local loopback address port 9222, exposed to EVERY session as the
`agent-browser` MCP server (`mcp__agent-browser__*` tools, Playwright MCP
against that CDP endpoint). Each session works in its own tab of the same
window; the operator watches everything live; N sessions concurrently.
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
- Known failure mode #5 (root-caused and fixed 2026-08-03): blank
  about-blank Chrome windows kept appearing unprompted. Cause: the launcher
  script started the browser at MCP-server spawn, and with eager tool
  loading enabled, MCP servers load on every session start - so every
  session opened a headed browser whether or not it ever browsed. Auto-resume
  at logon compounded this into several blank windows in a short window. Two
  amplifiers: (a) burst-started sessions raced - all saw the port down, all
  launched, and the losers' Chromes threw extra blank windows at the
  winner's profile; (b) when a Chrome owned the profile but CDP was
  unreachable, relaunching could never fix it (the remote-debugging port
  flag only applies to a profile's first instance) so each attempt added
  another dead window. FIX: launch is now lazy - the launcher no longer
  starts Chrome; a pre-tool-use hook on the agent-browser tools starts it on
  demand, so the window appears only when an agent actually browses. The
  script now also takes a named mutex (double-checked) and kills stale
  profile-owners before relaunching. Verified: 4 concurrent launchers => 1
  process / 1 tab; planted stale instance => killed and recovered.
- Known failure mode #3 (root-caused 2026-07-29, distinct from #1/#2 - NOT a
  pairing problem): Claude Code's deferred-tools feature (tool search) defers
  ALL MCP tools behind a `ToolSearch` tool, and in some contexts (observed
  with the just-released Fable 5 model on build 2.1.220) ToolSearch itself
  reports itself unavailable - leaving EVERY MCP tool unreachable (Chrome,
  project trackers, source control, Playwright, all of them) even though
  `/mcp` shows the servers connected. Signature: clean pipe, no stale host,
  extension paired, yet zero `mcp__*` tools AND no ToolSearch. Fixed at the
  root by forcing eager (non-deferred) tool loading for every session,
  launch-path-independent. If MCP tools ever vanish wholesale again, check
  that the eager-loading setting is still applied and that a Claude Code
  update hasn't renamed it. This setting trades a little session context for
  determinism; revisit only if the MCP tool count grows enough that eager
  loading hurts.
- Known failure mode #4 (root-caused 2026-07-29, and the real cause of the
  "restricted toolset" session that mode #3 was blamed for): a bridged/child
  session (a web-hosted bridge) gets a restricted toolset with zero MCP
  tools - Chrome, project trackers, source control, all of them - plus no
  web fetch/search or task tooling and no ToolSearch. The mode-#3 fix does
  NOT help here (verified: eager loading was applied in-session and tools
  were still absent, while a parallel plain-terminal session had Chrome
  tools working fine). Detection from inside the session: a specific
  environment variable is set to 1 when the session is bridged/child - MCP
  tools will never attach in that session. Fix: none in-session - do
  MCP-dependent work from a plain locally-launched terminal session.
  Corollary (burned 2026-07-29): child processes spawned FROM a bridged
  session inherit that same environment variable - so any test/probe
  session it launches is also toolless and behaves abnormally. Never test
  Chrome pairing from inside a bridged session; the harness poisons itself.
- New machine setup: install the "Claude in Chrome" extension, then enable it
  once (the setting does NOT sync between machines). Also port the
  `SessionStart` hook block (failure mode #2; the shell-profile wrappers are
  optional backup), and the eager-tool-loading setting (failure mode #3).
