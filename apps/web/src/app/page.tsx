import Link from "next/link";

import { rules } from "chaff/rules";

import { ContextBandsDiagram } from "@/components/ContextBandsDiagram";
import { DemoVideo } from "@/components/DemoVideo";
import { Stat } from "@/components/Stat";
import { loadCaseStudy } from "@/lib/case-study";
import { DOGFOOD_TODAY, loadDogfood } from "@/lib/dogfood";
import { SITE } from "@/lib/site";

const structural = rules.filter((r) => r.evidence === "structural").length;
const heuristics = rules.filter((r) => r.tier === "heuristic" && r.plannedMeasured !== true).length;
const planned = rules.filter((r) => r.plannedMeasured === true).length;
const measured = rules.filter((r) => r.evidence === "measured").length;
const total = rules.length;

function fmt(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function pct(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10;
}

export default async function HomePage(): Promise<React.JSX.Element> {
  const { before: caseStudyBefore } = await loadCaseStudy();
  const dogfood = await loadDogfood();

  const csSet = caseStudyBefore.sets[0];
  const dfSet = dogfood.sets[0];
  if (!csSet || !dfSet) throw new Error("home page: expected exactly one set in the case-study and dogfood results");

  const resident = csSet.profile.resident.tokens;
  const onDemand = csSet.profile.onDemand.tokens;
  const dropped = csSet.profile.dropped.tokens;
  const allTokens = resident + onDemand + dropped;

  // Bar widths are proportional to the real counts, with a visible floor so a
  // small band never renders as a hairline. The exact number is printed
  // regardless of bar width — the bar is the shape, the label is the fact.
  const widths = [resident, onDemand, dropped].map((t) => Math.max(pct(t, allTokens), 4));

  return (
    <div>
      {/* ══════════════════════════════════════════════════════ HERO ═════ */}
      <section className="ambient px-6 pt-14 pb-12 sm:pt-20 sm:pb-16">
        <div className="mx-auto grid max-w-6xl items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
          <div>
            <p className="eyebrow-chip rise">
              <span className="live-dot" />
              static analysis · zero network
            </p>

            <h1 className="display-1 rise rise-1 mt-5">
              <span className="text-amber">{pct(resident, allTokens)}%</span> of this context file reloads on{" "}
              <em className="not-italic">every single turn</em>.
            </h1>

            <p className="rise rise-2 mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
              {SITE.tagline}
            </p>

            <div className="rise rise-3 mt-7 flex flex-wrap gap-3">
              <Link href="/analyze" prefetch={false} className="btn btn-primary">
                Analyze a file in your browser
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <Link href="/rules" prefetch={false} className="btn btn-ghost">
                Read the rule catalog
              </Link>
            </div>

            <p className="rise rise-4 mt-6 flex flex-wrap gap-x-5 gap-y-1 font-house-mono text-[0.8125rem] text-ink-3">
              <span>
                <span className="text-ok">✓</span> runs in a Web Worker
              </span>
              <span>
                <span className="text-ok">✓</span> nothing uploaded
              </span>
              <span>
                <span className="text-ok">✓</span> MIT
              </span>
            </p>
          </div>

          {/* The analyzer's real output, rendered at size. Computed at build
              time by the same analyzer /analyze runs in your browser. */}
          <div className="float rise rise-2 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-rule bg-surface-2 px-4 py-3 font-house-mono text-xs tracking-wide text-ink-3">
              <span className="flex gap-[5px]">
                <i className="block size-[9px] rounded-full bg-fail/55" />
                <i className="block size-[9px] rounded-full bg-surface-3" />
                <i className="block size-[9px] rounded-full bg-surface-3" />
              </span>
              chaff analyze · case-study fixture
              <span className="ml-auto uppercase text-ok">build-time run</span>
            </div>

            <div className="px-5 pb-2 pt-5">
              <h2 className="font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-3">
                A real profile, not a mockup
              </h2>
              <p className="mt-1 font-house-mono text-[0.72rem] text-ink-3">
                {fmt(allTokens)} ref tokens across {csSet.profile.resident.files + csSet.profile.onDemand.files} file(s), o200k_base
              </p>
            </div>

            {/* Three piles of tokens, drawn to scale against each other. */}
            <div className="grid gap-3 px-5 pb-4 pt-3">
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-house-mono text-sm font-semibold">resident</span>
                  <span className="font-house-mono text-sm text-ink-2">
                    {fmt(resident)} <span className="text-ink-3">· {pct(resident, allTokens)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-3 overflow-hidden rounded-[5px] bg-surface-2 edge-top">
                  <i className="block h-full bg-ink-2" style={{ width: `${String(widths[0])}%` }} />
                </div>
                <p className="mt-1 font-house-mono text-[0.7rem] text-ink-3">
                  {csSet.profile.resident.files} file(s) · loads into context on every single turn
                </p>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-house-mono text-sm font-semibold">on-demand</span>
                  <span className="font-house-mono text-sm text-ink-2">
                    {fmt(onDemand)} <span className="text-ink-3">· {pct(onDemand, allTokens)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-3 overflow-hidden rounded-[5px] bg-surface-2 edge-top">
                  <i
                    className="block h-full border border-ink-3 bg-transparent"
                    style={{ width: `${String(widths[1])}%` }}
                  />
                </div>
                <p className="mt-1 font-house-mono text-[0.7rem] text-ink-3">
                  {csSet.profile.onDemand.files} file(s) · loads only when a path-scoped rule matches
                </p>
              </div>

              <div className="rounded-[8px] bg-amber/10 p-2.5 ring-1 ring-amber/30">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-house-mono text-sm font-semibold text-amber">dropped</span>
                  <span className="font-house-mono text-sm text-amber">
                    {fmt(dropped)} <span className="opacity-70">· {pct(dropped, allTokens)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-3 overflow-hidden rounded-[5px] bg-surface-2 edge-top">
                  <i className="block h-full bg-amber" style={{ width: `${String(widths[2])}%` }} />
                </div>
                <p className="mt-1 font-house-mono text-[0.7rem] text-amber/80">
                  past a documented read limit · silently cut every session, never loads
                </p>
              </div>
            </div>

            <p className="border-t border-rule px-5 py-4 font-house-mono text-[0.72rem] leading-relaxed text-ink-3">
              Most teams have never separated these three piles. Computed from the committed{" "}
              <a
                href={`${SITE.repoUrl}/tree/main/fixtures/case-study/before`}
                className="underline decoration-rule hover:text-amber"
              >
                case-study fixture
              </a>
              , the same way{" "}
              <Link href="/case-study" prefetch={false} className="underline decoration-rule hover:text-amber">
                the full case study
              </Link>{" "}
              is.
            </p>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════ READOUTS ═════ */}
      <section className="border-t border-rule bg-surface">
        <div className="mx-auto grid max-w-6xl grid-cols-2 md:grid-cols-4">
          <div className="px-6 py-8 sm:px-8 sm:py-9">
            <span className="readout-n text-amber">{pct(resident, allTokens)}%</span>
            <span className="mt-2.5 block font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-3">
              reloaded every turn
            </span>
            <span className="mt-1 block text-[0.8125rem] leading-snug text-ink-3">unscoped, on the fixture set</span>
          </div>
          <div className="px-6 py-8 shadow-[inset_1px_0_0_var(--color-rule)] sm:px-8 sm:py-9">
            <span className="readout-n">{fmt(dropped)}</span>
            <span className="mt-2.5 block font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-3">
              tokens silently cut
            </span>
            <span className="mt-1 block text-[0.8125rem] leading-snug text-ink-3">past a documented read limit</span>
          </div>
          <div className="px-6 py-8 shadow-[inset_0_1px_0_var(--color-rule)] md:shadow-[inset_1px_0_0_var(--color-rule)] sm:px-8 sm:py-9">
            <span className="readout-n text-ok">{String(structural)}</span>
            <span className="mt-2.5 block font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-3">
              ship enforced
            </span>
            <span className="mt-1 block text-[0.8125rem] leading-snug text-ink-3">structural, no eval needed</span>
          </div>
          <div className="px-6 py-8 shadow-[inset_1px_0_0_var(--color-rule),inset_0_1px_0_var(--color-rule)] md:shadow-[inset_1px_0_0_var(--color-rule)] sm:px-8 sm:py-9">
            <span className="readout-n">{String(measured)}</span>
            <span className="mt-2.5 block font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-3">
              measured so far
            </span>
            <span className="mt-1 block text-[0.8125rem] leading-snug text-ink-3">we would rather say that</span>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════ THE MECHANISM ════ */}
      <section className="border-t border-rule px-6 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <p className="kicker">the three piles</p>
          <h2 className="display-2 mt-3">Resident vs. on-demand vs. dropped</h2>
          <p className="mt-4 max-w-2xl leading-relaxed text-ink-2">
            Your CLAUDE.md loads on <em>every</em> turn. A skill body loads only when it routes. A{" "}
            <code className="font-house-mono text-ink">.claude/rules/*.md</code> file with{" "}
            <code className="font-house-mono text-ink">paths:</code> loads only for matching files. Content past
            MEMORY.md&rsquo;s documented read limit does not load at all.
          </p>

          <div className="panel mt-8 overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-rule px-4 py-3 font-house-mono text-[0.7rem] uppercase tracking-[0.08em] text-ink-3">
              <span className="text-ink-2">drawn to scale from the same analysis</span>
              <span>
                regenerated and diffed by CI —{" "}
                <a
                  href={`${SITE.repoUrl}/blob/main/scripts/diagram.mjs`}
                  className="underline decoration-rule hover:text-amber"
                >
                  scripts/diagram.mjs
                </a>
              </span>
            </div>
            <div className="p-4 sm:p-6">
              <ContextBandsDiagram />
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════ TWO TIERS + COUNT ════ */}
      <section className="border-t border-rule bg-surface px-6 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <p className="kicker">what is allowed to fail a build</p>
          <h2 className="display-2 mt-3">Two tiers gate a build. Everything else is labelled.</h2>

          <div className="mt-9 grid gap-4 lg:grid-cols-2">
            <div className="panel panel-hover p-6">
              <p className="font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ok">enforced · fails CI</p>
              <p className="mt-3 leading-relaxed text-ink-2">
                Either a <strong className="text-ink">structural</strong> fact — a broken import, or content past a
                documented read limit, both deterministic and needing no eval — or a{" "}
                <strong className="text-ink">measured</strong> behavioral claim backed by a committed, reproducible
                eval.
              </p>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-[8px] bg-surface-2 p-3 edge-top">
                  <span className="block font-house-mono text-2xl font-medium">{String(structural)}</span>
                  <span className="mt-1 block font-house-mono text-[0.68rem] uppercase tracking-[0.08em] text-ink-3">
                    structural
                  </span>
                </div>
                <div className="rounded-[8px] bg-surface-2 p-3 edge-top">
                  <span className="block font-house-mono text-2xl font-medium">{String(measured)}</span>
                  <span className="mt-1 block font-house-mono text-[0.68rem] uppercase tracking-[0.08em] text-ink-3">
                    measured
                  </span>
                </div>
              </div>
            </div>

            <div className="panel panel-hover p-6">
              <p className="font-house-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-3">
                The honest count, today
              </p>
              <p className="mt-3 leading-relaxed text-ink-2">
                <strong className="text-ink">{String(total)} rules</strong> in the v1 catalog:{" "}
                {String(structural)} structural facts enforced today, {String(heuristics)} heuristics labelled
                unmeasured in every line of output and excluded from the chaff score, and {String(planned)} planned
                measured-rule candidates — specified in full (three-arm design, ≥12-item battery, seeded bootstrap
                admission test) but <strong className="text-ink">not yet run</strong>, because running them costs
                real API spend and needs explicit approval.
              </p>
              <p className="mt-4 text-sm text-ink-3">
                <strong className="text-ink-2">
                  {String(measured)} of {String(total)} rules are measured so far.
                </strong>{" "}
                We would rather say that than pad the enforced tier.{" "}
                <Link href="/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
                  The rule catalog
                </Link>{" "}
                keeps a{" "}
                <Link href="/rules#graveyard" prefetch={false} className="underline decoration-rule hover:text-amber">
                  graveyard
                </Link>{" "}
                for rules that do not survive their eval.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════ THE RECORDING ════ */}
      <section className="border-t border-rule px-6 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-12">
            <div>
              <p className="kicker">the real thing, recorded</p>
              <h2 className="display-2 mt-3">Not a screencast.</h2>
              <p className="mt-4 leading-relaxed text-ink-2">
                A scripted run against the live site: paste a file with a broken{" "}
                <code className="font-house-mono text-ink">@</code>-import into{" "}
                <Link href="/analyze" prefetch={false} className="underline decoration-rule hover:text-amber">
                  /analyze
                </Link>
                , press Analyze, watch the finding appear.
              </p>
              <p className="mt-4 text-sm leading-relaxed text-ink-3">
                The corner badge is injected only for the recording and counts real network requests live. After the
                first analysis loads this site&rsquo;s own worker code (same-origin GET, expected), the
                upload/cross-origin count stays at zero for the rest of the run — which is the actual privacy claim (
                <a href={SITE.workerSourceUrl} className="underline decoration-rule hover:text-amber">
                  worker source
                </a>
                ). Recorded with{" "}
                <a
                  href={`${SITE.repoUrl}/blob/main/scripts/record-demo.mjs`}
                  className="underline decoration-rule hover:text-amber"
                >
                  scripts/record-demo.mjs
                </a>
                .
              </p>
            </div>
            <div className="panel overflow-hidden p-2">
              <DemoVideo />
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════ DOGFOOD ═════ */}
      <section className="border-t border-rule bg-surface px-6 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-14">
            <div>
              <p className="kicker">chaff, on chaff</p>
              <h2 className="display-2 mt-3">It holds itself to the bar it enforces.</h2>
              <p className="mt-4 leading-relaxed text-ink-2">
                The root{" "}
                <a
                  href={`${SITE.repoUrl}/blob/main/chaff.config.json`}
                  className="underline decoration-rule hover:text-amber"
                >
                  chaff.config.json
                </a>{" "}
                declares this repo&rsquo;s own working agreements (
                <a
                  href={`${SITE.repoUrl}/blob/main/CLAUDE.md`}
                  className="underline decoration-rule hover:text-amber"
                >
                  CLAUDE.md
                </a>
                ) as the set to analyze, and{" "}
                <a
                  href={`${SITE.repoUrl}/blob/main/evals/dogfood.eval.test.ts`}
                  className="underline decoration-rule hover:text-amber"
                >
                  evals/dogfood.eval.test.ts
                </a>{" "}
                asserts <code className="font-house-mono text-ink">--fail-on enforced</code> exits 0 on every CI run.
              </p>
              <p className="mt-4 font-house-mono text-sm text-ink-3">
                chaff analyze --today {DOGFOOD_TODAY}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="resident" value={fmt(dfSet.profile.resident.tokens)} sub="this file, o200k_base ref tok" />
              <Stat label="findings" value={String(dfSet.findings.length)} sub="enforced or heuristic" />
              <Stat label="chaff %" value={`${dfSet.score.chaffPct.toFixed(1)}%`} sub="clean" highlight />
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════ INSTALL ═════ */}
      <section className="border-t border-rule px-6 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <p className="kicker">pre-release</p>
          <h2 className="display-2 mt-3">Install</h2>

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-10">
            <div className="overflow-hidden rounded-[var(--radius-brand)] bg-paper shadow-[var(--edge-top),var(--elev-2)]">
              <div className="flex items-center gap-2 border-b border-rule bg-surface-2 px-4 py-2.5 font-house-mono text-[0.72rem] tracking-[0.06em] text-ink-3">
                <i className="block size-[9px] rounded-full bg-surface-3" />
                <i className="block size-[9px] rounded-full bg-surface-3" />
                <i className="block size-[9px] rounded-full bg-surface-3" />
                bash
              </div>
              <pre className="overflow-x-auto p-5 font-house-mono text-sm leading-[1.85]">
                <code>{`git clone ${SITE.repoUrl}
pnpm install && pnpm --filter chaff build
node packages/chaff/dist/cli/main.js analyze CLAUDE.md
# npx chaff@latest analyze (once the package publishes at M7)`}</code>
              </pre>
            </div>

            <div className="panel p-5">
              <p className="font-house-mono text-[0.72rem] uppercase tracking-[0.12em] text-ink-3">status</p>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">
                The CLI is not on npm yet — the workspace-local build above is the real path today. See{" "}
                <a href={`${SITE.repoUrl}#readme`} className="underline decoration-rule hover:text-amber">
                  the README
                </a>{" "}
                for current status, or{" "}
                <Link href="/docs" prefetch={false} className="underline decoration-rule hover:text-amber">
                  the docs
                </Link>{" "}
                for a five-minute quickstart.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
