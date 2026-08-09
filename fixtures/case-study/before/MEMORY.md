# Memory index

## Current state / session handoff

READ FIRST on resume. The 2026-07-29 frontier-upgrade session landed a permission
floor rewrite, a golden-runner harness, a laptop mirror job, the Chrome bridge
root-cause fix, and Agent Browser. Five things are pending the operator's decision
before the next session touches them:

1. Whether the golden-runner's nightly schedule should widen from one repo to all
   five portfolio repos, or stay scoped until the cost per run is measured for a
   month.
2. Whether the laptop mirror job pushes on every commit or batches hourly — hourly
   was chosen provisionally to avoid hammering the remote on rapid commit bursts.
3. Whether Agent Browser's shared profile should get a second, isolated profile
   for anything that touches a payment flow, even in test mode.
4. Whether the permission-floor rewrite's new deny-by-default rule set needs a
   grace-period allowlist for the three skills that broke under it during testing.
5. Whether the Chrome bridge fix should be back-ported to the older wrapper
   scripts still referenced by two scheduled tasks, or whether those tasks should
   be migrated to the new launch path instead and the old wrappers deleted.

None of these are urgent; all five were captured so the next session does not
have to reconstruct the open questions from scratch.

## Learning system

The mentor agent and the /learn curriculum live under General Vault\Learning.
Sessions are self-paced, build-first, and deliberately avoid walls of text — each
module ends in a working artifact, not a quiz. The Learning Hub runs locally at
localhost:7788 and is brought up automatically by the workbench's auto-resume job
at logon, so it is available without a manual start step.

Curriculum structure: modules are grouped into four tracks (agent architecture,
evals, deployment, and product sense), each with three to five sessions. Spaced
recall checkpoints land two sessions after a topic is first covered, not
immediately, on the theory that immediate recall tests recognition rather than
retention. Progress is tracked in a single JSON file per track so a session can
resume exactly where the last one left off, including which checkpoint is next
due.

Known friction: the Learning Hub's local server does not survive a machine
restart cleanly — the auto-resume job sometimes races a still-shutting-down
instance from the previous session and binds to a random fallback port instead
of 7788. The workaround today is a five-second delay before the auto-resume job
starts the server; a proper fix (a lock file checked before bind) is on the
backlog but not urgent since the workaround has held for several weeks.

## Three worlds

Three isolated identities live on this machine: Personal (C:\), Freelance
(D:\Freelance), and Client Work (D:\ClientWork). Each has its own root folder,
its own vault, and its own account boundary — nothing crosses between them
without an explicit, one-off exception the operator approves in the moment.
The registry describing all three in full lives at WORLDS.md; the short version
is that a new job or a new freelance client gets a new world only if it needs
full account separation, and a new freelance client under an existing freelance
identity is just a new folder, not a new world.

The AFK workflow (push notifications plus remote control) is scoped per world:
a push notification from a Client Work task never appears on a personal device
unless the operator opted that specific device into Client Work notifications.
The context-freshness law applies uniformly across all three worlds: after
material work, the owning world's vault gets updated in the same session, never
deferred to a later cleanup pass, because a stale vault taxes every session that
reads it afterward.

## Client work environment

The Client Work world stood up on D:\ClientWork on 2026-07-26. It carries its
own repos, its own brain vault, a guild of client-specific specialist agents, a
read-only watcher on the client's project tracker (writes are never permitted
from this side), and a deploy-with-permission rule — nothing reaches a client's
production environment without an explicit go-ahead in the same session as the
deploy. The laptop mirrors this world via a scheduled git job so both machines
stay in sync without a manual pull step.

Three recurring engagement types show up here: new site builds, enhancement
rounds on an existing build, and go-live coordination. Each has its own
checklist; go-live in particular has caused two near-misses in the past quarter
from DNS propagation being assumed complete before it actually was, so that
checklist now has an explicit "verify from an external resolver, not the local
one" step that did not exist before.

## Agent ecosystem initiative

Long-term plan, in motion since 2026-07-25: build a personal Claude Code agent
ecosystem — an orchestrator, a bench of role-specific agents, a library of
procedural skills, and an Obsidian knowledge layer connecting all of it — then
use that ecosystem to ship portfolio projects for passive income and reputation
in the agentic-engineering field.

The ecosystem is organized into eight divisions (design, engineering, growth,
operations, and four others), each with a director agent and a bench of
specialists. Admission into any division goes through one procedure so quality
does not drift member to member. A weekly groomer sweep reviews recent outcomes
and lessons and proposes concrete edits to existing members rather than letting
drift accumulate silently.

Cost discipline is a standing constraint: every board or pipeline invocation is
weighed against a solo-agent or skill-only alternative first, and boards are
reserved for decisions genuinely contested enough to need more than one
perspective. The five showcase-program projects (this repo among them) are the
ecosystem's current proving ground — each one is meant to demonstrate a
specific engineering capability end to end, not just to exist.

## Side project A

A personal swipe-to-match hiring app connecting freelancers with foreign
clients. Built and live on a hosting platform's free tier. Launch-gated behind
a waitlist-to-invites flow rather than open signup, so growth stays bounded
while the moderation and trust-and-safety surfaces get load-tested by a small
cohort first.

Repo lives at C:\Users\<USER>\side-project-a; the source of truth for current
state is its own AGENTS.md plus docs/PROGRESS.md, not this entry — this entry
is a pointer, and the detail here is deliberately kept short because the repo's
own docs are updated more often and drift is cheaper to fix in one place than
two. Remaining launch blockers: a custom domain, transactional email delivery,
and payment processing — all three are configuration and account-setup work,
not product work, which is why the product itself has been considered feature-
complete for the waitlist cohort for several weeks now.

## Acme Ops project

A FREELANCE client engagement for Acme Co, tracked under
D:\Freelance\acme-ops. Stages 1 and 2 are deployed and stable. Stage 3 is next:
a reporting dashboard the client requested after seeing Stage 2's data model
in a walkthrough call, not part of the original scope, priced and scheduled as
a change order rather than folded into the existing budget.

Stack: a small Workers-based backend, a static frontend, and a managed
Postgres instance for the reporting layer once Stage 3 lands. Client
communication runs entirely through the project tracker on a read-only basis
from this side — proposals and status updates are drafted here and sent
through the tracker's own interface, never posted directly by an agent.

## Claude Code account boundary

Claude Code itself runs on the client's account for billing reasons, but that
account boundary is administrative only: client data and client MCP servers
are off-limits regardless of which account is running the session, and all
personal and freelance work stays fully separated from anything client-owned.
This distinction has caused confusion exactly once, when a new MCP server was
provisioned under the wrong account during setup and had to be migrated before
first use — the provisioning checklist now has an explicit account-check step
as the first line item specifically because of that incident.

## Operating ideal: no ceilings

The standing philosophy across every world: build the tool when it does not
exist yet, rather than declaring a capability out of reach and working around
its absence indefinitely. The ecosystem is meant to grow into genuinely hard
disciplines over time — deep technical domains, not just the domains that were
easy to bootstrap first — on the theory that avoiding a hard discipline
permanently just relocates the ceiling rather than removing it.

## Portfolio site

Version 3.0 shipped. The real remaining blocker is that the domain has never
been indexed by search engines, which is a discovery problem rather than a
build problem — the site itself is complete and has been for some time. A
secondary open question is the hosting platform's free-tier terms around
commercial use, which has not been resolved one way or the other and blocks a
couple of monetization ideas that are otherwise ready to try.

## Showcase program

Five small, deliberately narrow tools, each meant to demonstrate one real
engineering capability rather than a broad feature set. Every one of them
ships with its own committed evidence — a fixture, an eval, a recorded demo —
so a visitor never has to take a claim on faith. The design direction for all
five is shared: a claim, immediately followed by the number or artifact that
proves it, followed by the exact command to reproduce it. Nothing above the
fold that was not generated from the repo itself.

Branding is shared too — one palette, one glyph language, one maker's mark
across all five, generated by the same deterministic script and copied
verbatim into each repo rather than reinvented per project. The five repos
link back to the portfolio site and to each other, which is also the
discovery play: five public properties, all pointing at a domain that
otherwise has no inbound links yet.

## Weekly review cadence

A short weekly pass across every world: check the cost ledger for anything
that crept up unnoticed, check the outcomes ledger for experiments that
finished and need a verdict recorded, and run the ecosystem groomer over
recent lessons to see whether any of them should become a permanent edit to
an agent or a skill rather than a one-off note. This cadence has caught two
subscription renewals that were no longer needed and one skill that had
quietly stopped matching its own trigger conditions after an unrelated
rename elsewhere in the config.

The review itself takes under fifteen minutes when done weekly; it took over
an hour the one time it was skipped for a month, which is the whole argument
for keeping it weekly rather than batching it.

## Backlog, unscheduled

A running list of ideas that have not been scoped yet: a second showcase
project pairing with an existing one on a shared theme, a small CLI wrapper
around the weekly review checklist so it can run non-interactively, and a
proposal to move the golden-runner's output from a flat log file into a
queryable store once the number of tracked repos grows past ten. None of
these are committed to; they are captured here so a slow week has somewhere
obvious to look for the next thing to scope properly.
