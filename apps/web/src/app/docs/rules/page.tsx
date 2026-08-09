import type { Metadata } from "next";
import Link from "next/link";

import { rules } from "chaff/rules";

import { DocsPage } from "@/components/DocsPage";
import { EvidenceBadge, TierBadge } from "@/components/RuleBadge";

export const metadata: Metadata = {
  title: "Rule tiers",
  description: "Two tiers gate a build; three evidence kinds explain why. Generated counts from the committed registry.",
};

const structural = rules.filter((r) => r.evidence === "structural");
const heuristic = rules.filter((r) => r.tier === "heuristic" && r.plannedMeasured !== true);
const planned = rules.filter((r) => r.plannedMeasured === true);
const measured = rules.filter((r) => r.evidence === "measured");

export default function RuleTiersPage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs/rules"
      title="Rule tiers"
      dek="Tier is the gate axis (does this fail a build). Evidence is the honesty axis (why should you believe it). They are printed separately on every finding, on purpose."
    >
      <section>
        <h2 className="text-xl font-semibold">Two tiers</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-rule text-left font-house-mono text-xs uppercase tracking-widest text-ink/60">
              <th className="py-2 pr-4">Tier</th>
              <th className="py-2">What it means</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-b border-rule">
              <td className="py-3 pr-4">
                <TierBadge tier="enforced" />
              </td>
              <td className="py-3 leading-relaxed text-ink/85">
                Fails a build by default (<code className="font-house-mono">--fail-on enforced</code>).
                Backed by either a structural fact or a measured eval — never by belief alone.
              </td>
            </tr>
            <tr>
              <td className="py-3 pr-4">
                <TierBadge tier="heuristic" />
              </td>
              <td className="py-3 leading-relaxed text-ink/85">
                Reported, labeled <code className="font-house-mono">unmeasured</code> in every line of
                output, excluded from the chaff% score, and never fails a build by default.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Three evidence kinds</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-rule text-left font-house-mono text-xs uppercase tracking-widest text-ink/60">
              <th className="py-2 pr-4">Evidence</th>
              <th className="py-2">What backs the claim</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-b border-rule">
              <td className="py-3 pr-4">
                <EvidenceBadge evidence="structural" />
              </td>
              <td className="py-3 leading-relaxed text-ink/85">
                A deterministic fact about the artifact — a broken <code className="font-house-mono">@</code>
                -import, content past a documented read limit, a schema/description mismatch. Asserts
                nothing about model behavior, so it needs no eval. Always tier <strong>enforced</strong>.
              </td>
            </tr>
            <tr className="border-b border-rule">
              <td className="py-3 pr-4">
                <EvidenceBadge evidence="measured" />
              </td>
              <td className="py-3 leading-relaxed text-ink/85">
                A falsifiable behavioral claim backed by a committed, reproducible eval (
                <Link
                  href="/docs/admission-pipeline"
                  prefetch={false}
                  className="underline decoration-rule hover:text-amber"
                >
                  the admission pipeline
                </Link>
                ): removing the flagged pattern measurably changes model behavior on a named battery,
                relative to a control edit of equal token size, on named models. Always tier{" "}
                <strong>enforced</strong>.
              </td>
            </tr>
            <tr>
              <td className="py-3 pr-4">
                <EvidenceBadge evidence="unmeasured" />
              </td>
              <td className="py-3 leading-relaxed text-ink/85">
                A behavioral claim believed, not yet measured. Always tier <strong>heuristic</strong>.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-6">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
          The count, generated from the registry
        </h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          <strong>{String(rules.length)} rules</strong> total: <strong>{String(measured.length)}</strong>{" "}
          measured, <strong>{String(structural.length)}</strong> structural (both enforced),{" "}
          <strong>{String(heuristic.length)}</strong> heuristic, and{" "}
          <strong>{String(planned.length)}</strong> planned-measured — heuristic placeholders for the
          admission pipeline with no detector implemented yet. This page cannot drift from{" "}
          <code className="font-house-mono">packages/chaff/src/core/rules/registry.ts</code> because it
          reads the same registry the CLI and{" "}
          <Link href="/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
            the full catalog
          </Link>{" "}
          do.
        </p>
        <p className="mt-3">
          <Link href="/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
            Read every rule — id, tier, evidence, claim, fix →
          </Link>
        </p>
      </section>
    </DocsPage>
  );
}
