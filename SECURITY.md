# Security

chaff has no server, no API, and no network calls in the analysis path (SPEC
§1/§5/§11). That is a design decision with security consequences worth
stating explicitly rather than leaving implicit.

## The browser-only privacy claim, and how to verify it

`/analyze` runs the exact same isomorphic core the CLI runs, in a
[Web Worker](https://developer.mozilla.org/docs/Web/API/Web_Workers_API),
inside your browser tab. Paste text, or drop files or a folder — nothing is
ever sent anywhere. There is no upload endpoint to send it to: the site has
**zero server functions** (no route handlers, no middleware, no API routes —
enforced by `apps/web/next.config.ts`'s `output: "export"` and re-verified
in CI by `scripts/assert-zero-functions.mjs`, which checks both the source
tree and the build artifacts for anything that would need a server).

**Verify it yourself, don't take our word for it:**

1. Open your browser's DevTools → Network tab before you paste or drop
   anything.
2. Run an analysis on `/analyze`.
3. Watch the Network tab. You will see the page's own static assets load
   once, and — the first time you analyze something — one additional
   JavaScript chunk load (the `o200k_base` tokenizer's rank table, ~980 KB
   gzipped, fetched from this same site's own static assets, never from the
   landing bundle — SPEC §10). You will **not** see any request fire
   *because* you pasted or dropped something, and you will see zero
   requests to any third-party host, ever.
4. Read the code that runs: the entire analysis pipeline inside the Worker
   is one file,
   [`apps/web/src/app/analyze/worker.ts`](https://github.com/jamessuuu/chaff/blob/main/apps/web/src/app/analyze/worker.ts).
   It imports `chaff/browser` (the same package the CLI imports) and posts
   the result back to the page. There is no `fetch`, no `XMLHttpRequest`, no
   `navigator.sendBeacon` — search the file if you don't believe the
   sentence.

This is also automated: `apps/web/e2e/analyze-worker.spec.ts` runs a real
analysis in a real Chromium browser via Playwright and asserts that every
network request fired during the run is a same-origin `GET` for a static
asset — no cross-origin request, no request carrying a body. It runs in CI
on every push.

**CLI and GitHub Action.** The `chaff` CLI (and the composite
[`action.yml`](action.yml) that wraps it) reads files you point it at and
makes **zero network calls, full stop** — verified by inspection: there is
no `fetch`, `XMLHttpRequest`, or any other network primitive anywhere in
`packages/chaff/src`. There is no `--tokenizer anthropic:<model>` flag or
any other network-touching option in `1.0.0-rc.1`. SPEC §3 Decision 5
*designs* a future narrow, opt-in exact-mode — `--tokenizer
anthropic:<model>`, sending text to Anthropic's free `count_tokens`
endpoint using your own API key, off by default, never in CI or the browser
— but that lands at M4 (tokenizer calibration), which requires a real API
key and spend approval and has not shipped. When it does land, this section
will be updated to describe exactly what it does, not before.

## The no-executable-config decision

`chaff.config.json` is the canonical config format and contains **no
executable code** — it is Zod-parsed JSON, unknown keys rejected
(`packages/chaff/src/core/config.ts`). This is deliberate: the web app
parses configs too (when you drop a folder that includes one), and a
JavaScript config would be a remote-code-execution surface the moment
untrusted config content reaches a browser tab. `.mjs`/`.ts` configs
(`defineConfig()`) are accepted **only by the Node CLI**, via a real dynamic
`import()`, for local ergonomics on files you already trust enough to run
`node` against — never in the browser, never from a dropped file, never in
CI's evidence-verification path.

## The reverse threat: your context files are the sensitive input

chaff's whole job is reading CLAUDE.md, AGENTS.md, MEMORY.md, skill and
subagent files, and tool definitions — files that routinely contain
internal project names, infrastructure details, client names, machine
paths, and other detail you would not want in a public issue tracker. chaff
does not redact anything for you: a `--json` result embeds the full text
around every finding's span.

**Before you paste a `chaff --json` result (or a screenshot of `chaff
analyze` output) into a public GitHub issue, a Slack channel outside your
org, or anywhere else outside your control: read it first.** This project's
own case study exists because of exactly this risk — the committed fixtures
under `fixtures/case-study/` are a **redacted derivative** of a real file,
not the file itself (machine paths, hostnames, employer/client names, and
email addresses replaced with obvious placeholders), and a CI secret-scan
(`scripts/secret-scan.mjs`) runs over `fixtures/**` on every push
specifically to catch a regression back toward real identifying detail in
that fixture. Apply the same discipline to your own output before you share
it.

## Typed error taxonomy, no stack traces

Every user-facing failure is a `ChaffError` with one of a fixed set of codes
(`ENTRY_UNREADABLE`, `SET_TOO_LARGE`, `BUDGET_MODEL_MISSING`,
`CALIBRATION_MISSING`, `TOKENIZER_DOWNGRADED`, `CONFIG_INVALID`,
`INTERNAL`) and a plain message — never a raw stack trace to the terminal
or the browser (SPEC §12 Feasibility item 5).

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on this repository
(Security → Report a vulnerability). Please do not open public issues for
security reports.
