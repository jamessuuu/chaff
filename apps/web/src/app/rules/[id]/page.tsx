import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getRuleOrNull, rules } from "chaff/rules";

import { EvidenceBadge, TierBadge } from "@/components/RuleBadge";

interface Props {
  params: Promise<{ id: string }>;
}

/** Build-time static params: exactly the committed registry, so a rule page can never 404 in prod for a real id and can never exist for a fake one. */
export function generateStaticParams(): { id: string }[] {
  return rules.map((r) => ({ id: r.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const rule = getRuleOrNull(id);
  if (rule === null) return { title: "Rule not found" };
  return { title: rule.id, description: rule.claim };
}

export default async function RuleDetailPage({ params }: Props): Promise<React.JSX.Element> {
  const { id } = await params;
  const rule = getRuleOrNull(id);
  if (rule === null) notFound();

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <Link href="/rules" prefetch={false} className="font-house-mono text-sm text-ink/60 hover:text-amber">
        ← rule catalog
      </Link>

      <h1 className="mt-4 font-house-mono text-2xl font-semibold">{rule.id}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <TierBadge tier={rule.tier} />
        <EvidenceBadge evidence={rule.evidence} />
        <span className="font-house-mono text-xs text-ink/50">severity: {rule.severity}</span>
      </div>

      {rule.plannedMeasured === true && (
        <div className="mt-6 border border-amber/40 bg-amber-soft rounded-[var(--radius-brand)] p-4 text-sm leading-relaxed">
          <p className="font-house-mono text-xs uppercase tracking-widest text-amber">Not yet measured</p>
          <p className="mt-2 text-ink/85">
            This is a planned measured rule (SPEC §8). It is currently tier <strong>heuristic</strong> with{" "}
            <strong>no committed eval</strong> — it reports nothing and gates nothing until its battery
            passes the recomputed admission test. Running that battery costs API spend and requires
            explicit approval; it is out of scope for this build. The tier flips to{" "}
            <strong>enforced</strong> / <strong>measured</strong> only when the evidence is committed to{" "}
            <code className="font-house-mono">evals/rules/{rule.id}/</code> and verified in CI.
          </p>
        </div>
      )}

      {rule.tier === "heuristic" && rule.plannedMeasured !== true && (
        <div className="mt-6 border border-rule rounded-[var(--radius-brand)] bg-white/40 p-4 text-sm leading-relaxed text-ink/80">
          A behavioral claim we believe and have not measured — labeled unmeasured in every reporter line,
          excluded from the chaff score, and never fails a build by default.
        </div>
      )}

      {rule.evidence === "structural" && (
        <div className="mt-6 border border-rule rounded-[var(--radius-brand)] bg-white/40 p-4 text-sm leading-relaxed text-ink/80">
          A deterministic fact about the artifact that asserts nothing about behavior, so it needs no eval
          (SPEC §6).
        </div>
      )}

      <section className="mt-8">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Claim</h2>
        <p className="mt-2 leading-relaxed">{rule.claim}</p>
      </section>

      <section className="mt-8">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Rationale</h2>
        <p className="mt-2 leading-relaxed text-ink/85">{rule.rationale}</p>
      </section>

      <section className="mt-8">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Fix</h2>
        <p className="mt-2 leading-relaxed text-ink/85">{rule.fix}</p>
      </section>

      <section className="mt-10 border-t border-rule pt-6">
        <p className="font-house-mono text-xs text-ink/50">
          chaff explain {rule.id} — same registry, offline, from the CLI.
        </p>
      </section>
    </div>
  );
}
