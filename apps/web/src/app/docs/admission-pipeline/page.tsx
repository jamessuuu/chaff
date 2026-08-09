import type { Metadata } from "next";
import Link from "next/link";

import { rules } from "chaff/rules";

import { DocsPage } from "@/components/DocsPage";

export const metadata: Metadata = {
  title: "Rule admission pipeline",
  description: "SPEC §8 — how a heuristic becomes a measured, enforced rule. Specified in full; not yet run in this build.",
};

const planned = rules.filter((r) => r.plannedMeasured === true);

export default function AdmissionPipelinePage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs/admission-pipeline"
      title="Rule admission pipeline"
      dek="How a heuristic earns tier enforced, evidence measured. Specified in full below — none of the three candidate batteries have been run in this build."
    >
      <section className="border border-amber/40 bg-amber-soft rounded-[var(--radius-brand)] p-4 text-sm leading-relaxed">
        <p className="font-house-mono text-xs uppercase tracking-widest text-amber">
          Specified, not yet run
        </p>
        <p className="mt-2 text-ink/85">
          Running a battery costs real API spend against a named model and needs explicit approval before
          any call is made — that is a deliberate gate, not an oversight. This build ships{" "}
          <strong>zero measured rules</strong>. The three candidates below (
          {planned.map((r, i) => (
            <span key={r.id}>
              {i > 0 && ", "}
              <Link href={`/rules/${r.id}`} prefetch={false} className="underline decoration-rule hover:text-amber">
                {r.id}
              </Link>
            </span>
          ))}
          ) are committed as <code className="font-house-mono">plannedMeasured: true</code> registry
          entries — tier <strong>heuristic</strong>, no detector implemented, reporting nothing and
          gating nothing until a committed eval passes the test below.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Three arms</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          Every battery runs the same file in three states, on the same items:
        </p>
        <ul className="mt-3 grid gap-2 text-sm leading-relaxed text-ink/85">
          <li>
            <strong>present</strong> — the flagged pattern left in place.
          </li>
          <li>
            <strong>removed</strong> — chaff&rsquo;s own suggested fix applied, and nothing else.
          </li>
          <li>
            <strong>control</strong> — an unrelated edit of equal token delta (±5%, verified from
            recorded counts, not asserted) elsewhere in the same file. The control is what separates
            &ldquo;this pattern hurts&rdquo; from &ldquo;shorter context helps&rdquo; — without it, a
            rule that only ever removes tokens could look like it works for the wrong reason.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Battery and runs</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          At least 12 items per rule, each scored by a <strong>named deterministic scorer</strong> — did
          the run take the action the current instruction requires, did it select the right tool, did it
          read the on-demand file rather than guess. No LLM judge anywhere in the gate; that is what lets
          CI re-derive the verdict for free, forever, without spending anything. k ≥ 5 repeats per (arm ×
          item), k ≥ 3 is the admissible floor, temperature 1.0 — the deployed condition, not a
          variance-suppressed one. Primary model claude-haiku-4-5; confirmation run on claude-sonnet-5. A
          rule admitted on one model is labeled with that model everywhere it appears — chaff never
          generalizes a measured effect past what was actually measured.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold">The admission test — pre-registered, recomputed by CI</h2>
        <p className="mt-3 leading-relaxed text-ink/85">All four must hold:</p>
        <ol className="mt-3 grid gap-2 text-sm leading-relaxed text-ink/85 list-decimal pl-5">
          <li>
            <code className="font-house-mono">removed − control ≥ +0.15</code> absolute pass rate.
          </li>
          <li>
            The 95% CI of <code className="font-house-mono">removed − control</code> from a{" "}
            <strong>seeded</strong> paired bootstrap over items (10,000 draws, fixed seed) excludes 0.
          </li>
          <li>
            Sign consistency: <code className="font-house-mono">removed ≥ control</code> on at least 8 of
            12 items.
          </li>
          <li>
            Direction sanity: <code className="font-house-mono">present ≤ removed</code>.
          </li>
        </ol>
        <p className="mt-3 leading-relaxed text-ink/85">
          The run file&rsquo;s own verdict field is advisory only. CI recomputes the admission statistic
          from the raw observation matrix with the fixed bootstrap seed and ignores whatever the run file
          claims — the artifact is checked, not trusted. CI also verifies: the config hash and battery
          hash in the newest run equal a recomputation over the current files; the shape gates (exactly 3
          arms, items ≥ 12, k ≥ 3, control token delta within ±5%); that the run&rsquo;s start time is
          after its pre-registration time; and staleness — a run older than 365 days, or naming a model
          absent from the current pricing manifest, fails the build outright with &ldquo;re-run or
          demote.&rdquo; Silent decay is the exact failure mode this whole design exists to prevent.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Graduation, and the graveyard</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          Heuristic → enforced happens in two PRs: the first commits{" "}
          <code className="font-house-mono">eval.config.json</code> plus the battery — pre-registration,
          merged before any run happens. The second commits the run data and flips the tier. A{" "}
          <strong>failed run is committed too</strong>, and the rule moves to{" "}
          <Link href="/rules#graveyard" prefetch={false} className="underline decoration-rule hover:text-amber">
            the graveyard
          </Link>{" "}
          — &ldquo;rules we believed and could not measure&rdquo; is the single most credible page a
          static-analysis tool can publish, and it costs nothing to keep honest. The reverse — enforced
          back to heuristic — happens the same way, dated, with the failing run kept rather than deleted.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Cost, capped, never in CI</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          The eval runner is local-only and needs a real API key — it never runs in CI, and CI never
          holds a key. A pre-flight estimate plus a running counter from each response&rsquo;s own usage
          field hard-aborts on a per-rule cap (default $2.00) and a program-wide cap (default $25). The
          full three-arm, 12-item, k=5 matrix is roughly 180 calls; at that shape the two-model run for one
          rule costs on the order of a dollar. This is the only place in the whole product that can spend
          money, and it is the one piece explicitly out of scope for this build.
        </p>
      </section>
    </DocsPage>
  );
}
