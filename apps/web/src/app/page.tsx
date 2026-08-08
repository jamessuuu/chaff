import Link from "next/link";

import { rules } from "chaff/rules";

import { SITE } from "@/lib/site";

const structural = rules.filter((r) => r.evidence === "structural").length;
const heuristics = rules.filter((r) => r.tier === "heuristic" && r.plannedMeasured !== true).length;
const planned = rules.filter((r) => r.plannedMeasured === true).length;
const measured = rules.filter((r) => r.evidence === "measured").length;
const total = rules.length;

export default function HomePage(): React.JSX.Element {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <p className="font-house-mono text-sm text-amber">static analysis · zero LLM · zero network</p>
      <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-tight">{SITE.name}</h1>
      <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink/85">{SITE.tagline}</p>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href="/analyze"
          className="inline-flex items-center rounded-[var(--radius-brand)] bg-ink px-5 py-3 font-house-mono text-sm text-paper hover:bg-amber"
        >
          Analyze a file in your browser →
        </Link>
        <Link
          href="/rules"
          className="inline-flex items-center rounded-[var(--radius-brand)] border border-ink px-5 py-3 font-house-mono text-sm hover:border-amber hover:text-amber"
        >
          Read the rule catalog
        </Link>
      </div>

      <section className="mt-14">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Install</h2>
        <pre className="mt-3 overflow-x-auto rounded-[var(--radius-brand)] border border-rule bg-white/60 p-4 font-house-mono text-sm leading-relaxed">
          <code>{`git clone ${SITE.repoUrl}
pnpm install && pnpm --filter chaff build
node packages/chaff/dist/cli/main.js analyze CLAUDE.md
# npx chaff@latest analyze — once the package publishes at M7`}</code>
        </pre>
        <p className="mt-2 text-sm text-ink/60">
          Pre-release: the CLI is not on npm yet (workspace-local build shown above). See{" "}
          <a href={`${SITE.repoUrl}#readme`} className="underline decoration-rule hover:text-amber">
            the README
          </a>{" "}
          for current status.
        </p>
      </section>

      <section className="mt-14 grid gap-10 sm:grid-cols-2">
        <div>
          <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
            Resident vs. on-demand
          </h2>
          <p className="mt-3 leading-relaxed text-ink/85">
            Your CLAUDE.md loads on <em>every</em> turn. A skill body loads only when it routes. A{" "}
            <code className="font-house-mono">.claude/rules/*.md</code> file with{" "}
            <code className="font-house-mono">paths:</code> loads only for matching files. Most teams have
            never separated these two piles of tokens. chaff profiles them separately, in a named
            tokenizer, per file — so &ldquo;what does this context cost on every turn&rdquo; has an actual
            number instead of a guess.
          </p>
        </div>
        <div>
          <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
            Findings with tiers you can trust
          </h2>
          <p className="mt-3 leading-relaxed text-ink/85">
            Two tiers gate a build: <strong>structural</strong> facts (a broken import, content past a
            documented read limit) and <strong>measured</strong> behavioral claims backed by a committed,
            reproducible eval. A third tier, <strong>heuristic</strong>, is believed but unmeasured — and
            says so in every line of output. Nothing in the enforced tier without evidence you can open
            and read.
          </p>
        </div>
      </section>

      <section className="mt-14 border border-rule rounded-[var(--radius-brand)] bg-white/50 p-6">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
          The honest count, today
        </h2>
        <p className="mt-3 text-lg leading-relaxed">
          <strong>{String(total)} rules</strong> in the v1 catalog: <strong>{String(structural)}</strong>{" "}
          structural facts that ship enforced today, <strong>{String(heuristics)}</strong> heuristics
          labeled unmeasured in every line of output, and <strong>{String(planned)}</strong> planned
          measured-rule candidates that are specified but{" "}
          <strong>not yet run — {String(measured)} are measured so far</strong>.
        </p>
        <p className="mt-3 text-ink/70">
          The measured tier is the whole point of this tool and the hardest part to fake. We would rather
          say &ldquo;{String(measured)} of {String(total)} measured, {String(planned)} planned&rdquo; today
          than pad the enforced tier with claims we haven&rsquo;t tested. See{" "}
          <Link href="/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
            the rule catalog
          </Link>{" "}
          — including the{" "}
          <Link href="/rules#graveyard" prefetch={false} className="underline decoration-rule hover:text-amber">
            graveyard
          </Link>{" "}
          for rules that didn&rsquo;t survive their eval.
        </p>
      </section>
    </div>
  );
}
