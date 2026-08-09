import type { Metadata } from "next";
import Link from "next/link";

import { DocsPage } from "@/components/DocsPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Limitations",
  description: "Static analysis only, ref-tokenizer estimates, false negatives preferred over false positives — named plainly.",
};

export default function LimitationsPage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs/limitations"
      title="Limitations"
      dek="What chaff deliberately does not attempt, and where its numbers are estimates rather than measurements. If a limitation below changes what you'd do with a result, read it before trusting the result."
    >
      <Limitation title="Static analysis only">
        <p>
          chaff cannot see how your harness actually assembles context unless you feed it{" "}
          <code className="font-house-mono">--from-instructions-log</code> (Claude Code&rsquo;s{" "}
          <code className="font-house-mono">InstructionsLoaded</code> hook log, which names exactly which
          files loaded and why). Without it, residency is <em>modeled</em> from documented rules, not
          observed. The model is doc-derived and cited per rule for the{" "}
          <code className="font-house-mono">claude-code</code> harness; for{" "}
          <code className="font-house-mono">generic</code>, nothing is resident unless you declare it.
        </p>
      </Limitation>

      <Limitation title="Measured deltas don't automatically transfer">
        <p>
          When a rule graduates to tier <strong>enforced</strong>, evidence{" "}
          <strong>measured</strong> (see{" "}
          <Link
            href="/docs/admission-pipeline"
            prefetch={false}
            className="underline decoration-rule hover:text-amber"
          >
            the admission pipeline
          </Link>
          ), its evidence is scoped to the named models and named battery it was measured on. A rule
          admitted on <code className="font-house-mono">claude-haiku-4-5</code> stays labeled with that
          model everywhere it appears in output, and never silently generalizes to a model it was not run
          against — a rule whose effect vanishes on a larger model stays enforced with the scope printed,
          because that divergence is itself a finding worth knowing.
        </p>
      </Limitation>

      <Limitation title="Token counts are ref-tokenizer estimates, unbanded, today">
        <p>
          Every number in this release is the <code className="font-house-mono">o200k_base</code>{" "}
          ref-tokenizer count — pure JS, deterministic, identical in Node and the browser. The design
          calls for a per-model calibration band and an opt-in{" "}
          <code className="font-house-mono">--tokenizer anthropic:&lt;model&gt;</code> exact mode using
          Anthropic&rsquo;s free <code className="font-house-mono">count_tokens</code> endpoint — that
          lands at a later milestone and is <strong>not implemented in this release</strong>. No{" "}
          <code className="font-house-mono">chars/4</code> mode ships either: fake precision is worse than
          an honest interval would be, and an honest interval is not built yet.
        </p>
      </Limitation>

      <Limitation title="Load classification is doc-derived, and declaration-only past Claude Code">
        <p>
          <code className="font-house-mono">--harness generic</code> never guesses what is resident — an
          undeclared entry prints a note and is treated as on-demand. Other harnesses (Cursor, Windsurf,
          Cline) are not modeled at all: their load semantics are not documented well enough to model
          honestly yet, and a profile would rather say nothing than guess wrong.
        </p>
      </Limitation>

      <Limitation title="No LLM means no genuine semantic understanding">
        <p>
          chaff matches structural shapes — a broken import, near-duplicate shingles, a description with
          no trigger word — not meaning. It cannot tell you that two sentences contradict each other in
          spirit if they share no structural signal. <strong>False negatives are expected, and
          deliberately preferred over false positives:</strong> a missed contradiction costs you nothing
          you did not already have; a false alarm on a well-written file costs a broken build and, worse,
          teaches you to ignore the tool the next time it is right.
        </p>
      </Limitation>

      <section className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-6">
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
          What chaff will never do
        </h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          Not a roadmap gap — a design boundary. No LLM anywhere in the product, not even an opt-in
          &ldquo;explain this finding&rdquo; tier (it would make output non-reproducible and put a key
          path in a $0 tool). No security or prompt-injection scanning. No rewriting your prose —{" "}
          <code className="font-house-mono">--fix</code> applies only mechanical, span-local edits. No
          score without a named tokenizer. No enforced behavioral rule without a committed eval behind it.
        </p>
        <p className="mt-3 text-sm text-ink/60">
          See{" "}
          <a
            href={`${SITE.repoUrl}/blob/main/docs/SPEC.md`}
            className="underline decoration-rule hover:text-amber"
          >
            SPEC.md §1
          </a>{" "}
          for the full non-goals list, and{" "}
          <a
            href={`${SITE.repoUrl}/blob/main/SECURITY.md`}
            className="underline decoration-rule hover:text-amber"
          >
            SECURITY.md
          </a>{" "}
          for the browser-only privacy claim and how to verify it yourself.
        </p>
      </section>
    </DocsPage>
  );
}

function Limitation({ title, children }: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section>
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-3 leading-relaxed text-ink/85">{children}</div>
    </section>
  );
}
