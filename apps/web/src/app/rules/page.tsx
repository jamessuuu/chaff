import type { Metadata } from "next";
import Link from "next/link";

import { rules } from "chaff/rules";

import { EvidenceBadge, TierBadge } from "@/components/RuleBadge";

export const metadata: Metadata = {
  title: "Rule catalog",
  description: "Every chaff rule — id, tier, evidence kind, claim, and fix — generated from the committed registry.",
};

const structural = rules.filter((r) => r.evidence === "structural");
const heuristic = rules.filter((r) => r.tier === "heuristic" && r.plannedMeasured !== true);
const planned = rules.filter((r) => r.plannedMeasured === true);
const measured = rules.filter((r) => r.evidence === "measured");

function RuleRow({ rule }: { rule: (typeof rules)[number] }): React.JSX.Element {
  return (
    <li className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/rules/${rule.id}`} prefetch={false} className="font-house-mono text-sm font-semibold hover:text-amber">
          {rule.id}
        </Link>
        <TierBadge tier={rule.tier} />
        <EvidenceBadge evidence={rule.evidence} />
        <span className="font-house-mono text-xs text-ink/50">{rule.severity}</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink/80">{rule.claim}</p>
    </li>
  );
}

export default function RulesPage(): React.JSX.Element {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Rule catalog</h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-ink/80">
        Generated at build time from the committed rule registry (
        <code className="font-house-mono">packages/chaff/src/core/rules/registry.ts</code>) — a page here
        cannot claim something the registry does not contain. {String(rules.length)} rules total:{" "}
        {String(measured.length)} measured, {String(structural.length)} structural, {String(heuristic.length)}{" "}
        heuristic, {String(planned.length)} planned-measured (not yet run).
      </p>

      {measured.length > 0 && (
        <section className="mt-10">
          <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
            Measured ({String(measured.length)})
          </h2>
          <ul className="mt-4 grid gap-3">
            {measured.map((r) => (
              <RuleRow key={r.id} rule={r} />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
          Structural ({String(structural.length)}) — enforced, no eval needed
        </h2>
        <p className="mt-2 text-sm text-ink/70">
          Deterministic facts about the artifact. They assert nothing about model behavior, so they need
          no eval to be trusted.
        </p>
        <ul className="mt-4 grid gap-3">
          {structural.map((r) => (
            <RuleRow key={r.id} rule={r} />
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
          Heuristic ({String(heuristic.length)}) — never fails a build by default
        </h2>
        <p className="mt-2 text-sm text-ink/70">
          Behavioral claims we believe and have not measured. Labeled unmeasured in every reporter line,
          excluded from the chaff score.
        </p>
        <ul className="mt-4 grid gap-3">
          {heuristic.map((r) => (
            <RuleRow key={r.id} rule={r} />
          ))}
        </ul>
      </section>

      {planned.length > 0 && (
        <section className="mt-10">
          <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
            Planned measured ({String(planned.length)}) — specified, not yet run
          </h2>
          <p className="mt-2 text-sm text-ink/70">
            These are today&rsquo;s heuristic placeholders for the SPEC §8 admission pipeline. Each reports
            nothing and gates nothing until its committed eval passes the recomputed admission test. That
            requires James&rsquo;s API key and spend approval and is explicitly out of scope for this
            build — the tier flips only when the evidence lands.
          </p>
          <ul className="mt-4 grid gap-3">
            {planned.map((r) => (
              <RuleRow key={r.id} rule={r} />
            ))}
          </ul>
        </section>
      )}

      <section id="graveyard" className="mt-10 scroll-mt-24">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Graveyard</h2>
        <div className="mt-4 border border-dashed border-rule rounded-[var(--radius-brand)] p-6 text-sm text-ink/70">
          <p>
            Empty — nothing here yet. When a planned-measured rule&rsquo;s eval fails the SPEC §8 admission
            test, the rule and its failing run land here, dated, instead of being quietly dropped.{" "}
            &ldquo;Rules we believed and could not measure&rdquo; is the single most credible page a static-analysis
            tool can publish, and it costs nothing to keep honest.
          </p>
        </div>
      </section>
    </div>
  );
}
