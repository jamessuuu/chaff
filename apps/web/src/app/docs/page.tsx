import type { Metadata } from "next";
import Link from "next/link";

import { DocsPage } from "@/components/DocsPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Docs",
  description: "Install, quickstart, concepts, rule tiers, the admission pipeline, failure modes, and limitations.",
};

export default function DocsIndexPage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs"
      title="Docs"
      dek="Everything here is written for someone who has never seen chaff and is deciding, in about ninety seconds, whether it is serious."
    >
      <section>
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Install</h2>
        <pre className="mt-3 overflow-x-auto rounded-[var(--radius-brand)] border border-rule bg-surface-2 p-4 font-house-mono text-sm leading-relaxed">
          <code>{`git clone ${SITE.repoUrl}
cd chaff
pnpm install
pnpm --filter chaff build`}</code>
        </pre>
        <p className="mt-2 text-sm text-ink/60">
          chaff is pre-release and not on npm yet, so this workspace-local build is the only way to run it
          today. See{" "}
          <Link href="/docs/quickstart" prefetch={false} className="underline decoration-rule hover:text-amber">
            the quickstart
          </Link>{" "}
          for the first real analysis.
        </p>
      </section>

      <section>
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Where to go next</h2>
        <ul className="mt-3 grid gap-4">
          <DocLink
            href="/docs/quickstart"
            label="Quickstart"
            desc="Five minutes: install, write a small context file with one real problem, run chaff, read the finding."
          />
          <DocLink
            href="/docs/concepts"
            label="Concepts"
            desc="Resident vs. on-demand vs. dropped, and why the chaff% numerator excludes heuristics and set-level aggregates."
          />
          <DocLink
            href="/docs/rules"
            label="Rule tiers"
            desc="Two tiers gate a build (enforced, heuristic); three evidence kinds explain why (measured, structural, unmeasured)."
          />
          <DocLink
            href="/docs/admission-pipeline"
            label="Rule admission pipeline"
            desc="SPEC §8: how a heuristic becomes a measured, enforced rule. Specified in full; not yet run in this build."
          />
          <DocLink
            href="/docs/failure-modes"
            label="Failure modes"
            desc="What chaff does when an entry is missing, a glob matches nothing, a schema is malformed, or a run itself goes wrong."
          />
          <DocLink
            href="/docs/limitations"
            label="Limitations"
            desc="Static analysis only. Ref-tokenizer estimates. False negatives preferred over false positives. Named plainly."
          />
        </ul>
      </section>

      <section>
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Also useful</h2>
        <p className="mt-3 leading-relaxed text-ink/80">
          <Link href="/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
            The rule catalog
          </Link>{" "}
          is generated at build time from the committed registry: every id, tier, evidence kind, claim,
          and fix, including the graveyard.{" "}
          <Link href="/case-study" prefetch={false} className="underline decoration-rule hover:text-amber">
            The case study
          </Link>{" "}
          runs chaff on a real, redacted context file, before and after a fix, with every number computed
          at build time.{" "}
          <a
            href={`${SITE.repoUrl}/blob/main/docs/SPEC.md`}
            className="underline decoration-rule hover:text-amber"
          >
            SPEC.md
          </a>{" "}
          is the frozen design document these docs summarize; where they disagree, SPEC.md is binding.
        </p>
      </section>
    </DocsPage>
  );
}

function DocLink({ href, label, desc }: { href: string; label: string; desc: string }): React.JSX.Element {
  return (
    <li className="border border-rule rounded-[var(--radius-brand)] bg-surface p-4">
      <Link href={href} prefetch={false} className="font-house-mono text-sm font-semibold hover:text-amber">
        {label} →
      </Link>
      <p className="mt-2 text-sm leading-relaxed text-ink/75">{desc}</p>
    </li>
  );
}
