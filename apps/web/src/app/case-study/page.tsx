import type { Metadata } from "next";
import Link from "next/link";

import type { Finding, Result } from "chaff";

import { FindingCard } from "@/components/FindingCard";
import { CASE_STUDY_TODAY, loadCaseStudy } from "@/lib/case-study";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Case study",
  description: "chaff run on a real, redacted CLAUDE.md — before, the fix, and after — reproducible from the committed fixtures.",
};

function fmt(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function residentTotal(result: Result): number {
  return result.sets.reduce((sum, s) => sum + s.profile.resident.tokens, 0);
}

function allFindings(result: Result): Finding[] {
  return result.sets.flatMap((s) => s.findings);
}

/**
 * Line count of the committed `before/CLAUDE.md` fixture — read from the
 * real analyzer's own `profile.entries[].lines`, not hand-typed, so this
 * number can never drift from the fixture the way the old hardcoded "231"
 * did (the real file is 233 lines; see CHANGELOG for the fix).
 */
function claudeMdLines(result: Result): number {
  for (const s of result.sets) {
    for (const e of s.profile.entries) {
      if (e.path === "CLAUDE.md") return e.lines;
    }
  }
  return 0;
}

export default async function CaseStudyPage(): Promise<React.JSX.Element> {
  const { before, after } = await loadCaseStudy();
  const beforeTokens = residentTotal(before);
  const afterTokens = residentTotal(after);
  const beforeFindings = allFindings(before);
  const afterFindings = allFindings(after);
  const saved = beforeTokens - afterTokens;
  const savedPct = beforeTokens === 0 ? 0 : Math.round((saved / beforeTokens) * 1000) / 10;
  const unverified = before.sets.reduce((sum, s) => sum + s.score.unverifiedTokens, 0);
  const beforeLines = claudeMdLines(before);

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Case study</h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-ink/80">
        chaff run on a real operator&rsquo;s Claude Code context ({beforeLines} lines, resident on every session
        on that machine) — before, the fix, and after. Receipts, not a mockup: every number below is computed
        at build time by the real analyzer against the committed fixtures — the same result the CLI would
        print, reproducible from a clean clone.
      </p>

      <div className="mt-6 border border-amber/40 bg-amber-soft rounded-[var(--radius-brand)] p-4 text-sm leading-relaxed">
        <p className="font-house-mono text-xs uppercase tracking-widest text-amber">Redacted derivative</p>
        <p className="mt-2 text-ink/85">
          This is <strong>not</strong> a copy of anyone&rsquo;s real dotfile. Machine-specific paths,
          hostnames, employer/client names, and email addresses have been replaced with obvious
          placeholders (<code className="font-house-mono">&lt;USER&gt;</code>,{" "}
          <code className="font-house-mono">CLIENT WORK</code>, <code className="font-house-mono">Acme Ops</code>
          , …); the technical substance — the failure-mode archaeology, the structure, the token weight —
          is preserved so the findings below are real, not staged. Both files are committed under{" "}
          <a
            href={`${SITE.repoUrl}/tree/main/fixtures/case-study`}
            className="underline decoration-rule hover:text-amber"
          >
            fixtures/case-study/
          </a>{" "}
          and scanned by a CI secret-scan on every push.
        </p>
      </div>

      <section className="mt-12 grid gap-6 sm:grid-cols-3">
        <div className="border border-rule rounded-[var(--radius-brand)] p-5">
          <p className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Before</p>
          <p className="mt-2 text-3xl font-semibold font-house-mono">{fmt(beforeTokens)}</p>
          <p className="text-sm text-ink/60">resident ref tok ({before.tokenizer})</p>
        </div>
        <div className="border border-rule rounded-[var(--radius-brand)] p-5">
          <p className="font-house-mono text-xs uppercase tracking-widest text-ink/60">After</p>
          <p className="mt-2 text-3xl font-semibold font-house-mono">{fmt(afterTokens)}</p>
          <p className="text-sm text-ink/60">resident ref tok ({after.tokenizer})</p>
        </div>
        <div className="border border-amber/50 bg-amber-soft rounded-[var(--radius-brand)] p-5">
          <p className="font-house-mono text-xs uppercase tracking-widest text-amber">Saved</p>
          <p className="mt-2 text-3xl font-semibold font-house-mono">
            {fmt(saved)} <span className="text-lg">({savedPct}%)</span>
          </p>
          <p className="text-sm text-ink/70">moved on-demand, not deleted</p>
        </div>
      </section>

      <section className="mt-14">
        <h2 className="text-xl font-semibold">The fix</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-ink/80">
          The single largest resident chunk was ~110 lines of Chrome/Agent-Browser failure-mode
          archaeology — mechanisms, root causes, verified-N-of-3 notes — paid for on <em>every</em> turn,
          including the vast majority of sessions that never touch a browser tool. The fix: keep one
          routing line resident (which MCP path to use, and when) and move the archaeology into{" "}
          <code className="font-house-mono">.claude/rules/browser-control-troubleshooting.md</code> scoped
          with a <code className="font-house-mono">paths:</code> frontmatter key, so it loads only when
          browser tooling is actually in play. This is the exact shape of the flagship candidate rule,{" "}
          <Link href="/rules/resident.on-demand-knowledge" prefetch={false} className="underline decoration-rule hover:text-amber">
            resident.on-demand-knowledge
          </Link>{" "}
          — demonstrated here by the profiler&rsquo;s real numbers, even though that specific rule is not
          yet measured (see below).
        </p>
        <p className="mt-3 max-w-2xl leading-relaxed text-ink/80">
          A second, unrelated problem in the same file: <code className="font-house-mono">MEMORY.md</code>{" "}
          had grown into inlined notes instead of an index of links, past the documented 200-line read
          limit — the tail was being cut and silently never reaching the model, which is exactly what{" "}
          <Link href="/rules/memory.index-over-read-limit" prefetch={false} className="underline decoration-rule hover:text-amber">
            memory.index-over-read-limit
          </Link>{" "}
          exists to catch. The fix there: trim it back to an index, moving the detail into the topic
          files it was supposed to point at.
        </p>
      </section>

      <section className="mt-14">
        <h2 className="text-xl font-semibold">
          Findings — before ({String(beforeFindings.length)})
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/70">
          Pinned <code className="font-house-mono">--today {CASE_STUDY_TODAY}</code>. Reproduce with{" "}
          <code className="font-house-mono">
            node packages/chaff/dist/cli/main.js analyze --today {CASE_STUDY_TODAY}
          </code>{" "}
          (<code className="font-house-mono">npx chaff@latest analyze</code> once the package publishes)
          from{" "}
          <a
            href={`${SITE.repoUrl}/tree/main/fixtures/case-study/before`}
            className="underline decoration-rule hover:text-amber"
          >
            fixtures/case-study/before/
          </a>
          .
        </p>
        {beforeFindings.length === 0 ? (
          <p className="mt-4 text-sm text-ink/60">Clean.</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {beforeFindings.map((f, i) => (
              <FindingCard key={`${f.ruleId}-${String(i)}`} f={f} />
            ))}
          </ul>
        )}
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink/70">
          <strong>chaff% still reads 0.0%</strong> on this file, and the reason is not the one you would
          guess. Four of the five findings above are tier <strong>heuristic</strong> — believed, not
          measured, and excluded from the score by design; their {fmt(unverified)} resident ref tokens
          show up in the <code className="font-house-mono">UNVERIFIED</code> line instead. But the fifth,{" "}
          <Link href="/rules/memory.index-over-read-limit" prefetch={false} className="underline decoration-rule hover:text-amber">
            memory.index-over-read-limit
          </Link>
          , <strong>is enforced</strong> — and still contributes nothing to chaff%, because its span
          anchors on the <code className="font-house-mono">MEMORY.md</code> content past the read limit,
          which by definition was never resident to begin with (it is counted in{" "}
          <code className="font-house-mono">DROPPED</code>, not <code className="font-house-mono">
            RESIDENT
          </code>
          ). An enforced finding with zero effect on chaff% is Decision 6 working as designed, not a bug:
          the numerator only ever counts resident tokens under an enforced span. &ldquo;0% chaff&rdquo; is
          not the same claim as &ldquo;clean file&rdquo; either way — read the{" "}
          <Link href="/docs/concepts" prefetch={false} className="underline decoration-rule hover:text-amber">
            concepts page
          </Link>{" "}
          for the full definition.
        </p>
      </section>

      <section className="mt-14">
        <h2 className="text-xl font-semibold">
          Findings — after ({String(afterFindings.length)})
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/70">
          Same analyzer, same rules, the fixed fixture at{" "}
          <a
            href={`${SITE.repoUrl}/tree/main/fixtures/case-study/after`}
            className="underline decoration-rule hover:text-amber"
          >
            fixtures/case-study/after/
          </a>
          .
        </p>
        {afterFindings.length === 0 ? (
          <p className="mt-4 border border-rule rounded-[var(--radius-brand)] bg-white/50 p-4 text-sm text-ink/70">
            Clean — 0 findings, {fmt(afterTokens)} resident ref tok.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {afterFindings.map((f, i) => (
              <FindingCard key={`${f.ruleId}-${String(i)}`} f={f} />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-14 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">What&rsquo;s not here yet</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-ink/80">
          The SPEC&rsquo;s original notes on this file also name a superseded-instruction scar (an entry
          corrected in place instead of removed) and a resident/on-demand knowledge split — both map to
          planned measured rules (
          <Link href="/rules/contradiction.superseded-instruction" prefetch={false} className="underline decoration-rule hover:text-amber">
            contradiction.superseded-instruction
          </Link>
          ,{" "}
          <Link href="/rules/resident.on-demand-knowledge" prefetch={false} className="underline decoration-rule hover:text-amber">
            resident.on-demand-knowledge
          </Link>
          ) that have no detector yet. This build ships zero measured rules — see{" "}
          <Link href="/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
            the rule catalog
          </Link>{" "}
          for what &ldquo;planned&rdquo; means and why it reports nothing until its eval passes.
        </p>
      </section>
    </div>
  );
}
