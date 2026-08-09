import type { Metadata } from "next";
import Link from "next/link";

import { ContextBandsDiagram } from "@/components/ContextBandsDiagram";
import { DocsPage } from "@/components/DocsPage";

export const metadata: Metadata = {
  title: "Concepts",
  description: "Resident vs. on-demand vs. dropped, and why the chaff% numerator excludes heuristics and set-level aggregates.",
};

export default function ConceptsPage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs/concepts"
      title="Concepts"
      dek="Two ideas do most of the work: the resident/on-demand/dropped split, and a chaff% definition built to survive a hostile reading."
    >
      <section>
        <h2 className="text-xl font-semibold">Resident, on-demand, dropped</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          A context file does not cost the same amount every turn. Claude Code&rsquo;s own documented
          rules put every entry into one of three classes, and chaff models them separately instead of
          reporting one undifferentiated token count:
        </p>
        <ul className="mt-4 grid gap-3 text-sm leading-relaxed text-ink/85">
          <li>
            <strong>Resident</strong> — loaded in full, every turn, whether or not the turn needs it: the
            root <code className="font-house-mono">CLAUDE.md</code>, ancestor{" "}
            <code className="font-house-mono">CLAUDE.md</code>/<code className="font-house-mono">
              CLAUDE.local.md
            </code>{" "}
            files, their <code className="font-house-mono">@</code>-imports, tool definitions,{" "}
            <code className="font-house-mono">.claude/rules/*.md</code> files with no{" "}
            <code className="font-house-mono">paths:</code> key, and{" "}
            <code className="font-house-mono">MEMORY.md</code> up to its read limit.
          </li>
          <li>
            <strong>On-demand</strong> — loaded only when something routes to it: skill and subagent
            bodies (their frontmatter <code className="font-house-mono">description</code> is resident;
            the body is not), <code className="font-house-mono">.claude/rules/*.md</code> files scoped
            with <code className="font-house-mono">paths:</code>, subdirectory{" "}
            <code className="font-house-mono">CLAUDE.md</code> files, and{" "}
            <code className="font-house-mono">MEMORY.md</code> topic files.
          </li>
          <li>
            <strong>Dropped</strong> — never loaded at all.{" "}
            <code className="font-house-mono">MEMORY.md</code> content past the documented 200-line / 25
            KB cut (whichever comes first) is cut on every load, silently, whether the author knows it or
            not.
          </li>
        </ul>
        <p className="mt-4 leading-relaxed text-ink/85">
          For the <code className="font-house-mono">generic</code> harness, none of this is guessed:
          nothing is resident unless you declare it, and an undeclared entry prints a note rather than an
          assumption.
        </p>
      </section>

      <section>
        <div className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-4 sm:p-6">
          <ContextBandsDiagram />
        </div>
      </section>

      <section>
        <h2 className="text-xl font-semibold">The chaff% numerator, defined to survive a hostile reading</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          <code className="font-house-mono">
            chaff% = (resident tokens under enforced-finding spans, deduplicated) / (total resident tokens)
          </code>
          , per set, per named tokenizer. Every clause in that definition is there to close a specific way
          the number could be gamed or misread:
        </p>
        <dl className="mt-4 grid gap-4 text-sm leading-relaxed text-ink/85">
          <div>
            <dt className="font-house-mono font-semibold text-ink">enforced-finding spans only</dt>
            <dd className="mt-1">
              <strong>Heuristic findings are excluded entirely.</strong> A believed-but-unmeasured claim
              cannot inflate a score that is supposed to mean &ldquo;evidence-backed.&rdquo; Their token
              weight still gets reported — as the separate{" "}
              <code className="font-house-mono">UNVERIFIED</code> line — so it is visible without being
              counted.
            </dd>
          </div>
          <div>
            <dt className="font-house-mono font-semibold text-ink">deduplicated</dt>
            <dd className="mt-1">
              Overlapping spans are merged before counting, so two rules flagging the same bytes cannot
              double the number. No rule may claim a span larger than the text it identifies, either — a
              finding&rsquo;s anchor cannot quietly annex neighboring, unflagged prose.
            </dd>
          </div>
          <div>
            <dt className="font-house-mono font-semibold text-ink">resident tokens only</dt>
            <dd className="mt-1">
              On-demand and dropped tokens never enter either side of the ratio. A file that is mostly
              on-demand content cannot be made to look worse (or better) by folding tokens it never pays
              for every turn into the count.
            </dd>
          </div>
          <div>
            <dt className="font-house-mono font-semibold text-ink">
              set-level aggregates are excluded from the numerator, on purpose
            </dt>
            <dd className="mt-1">
              <code className="font-house-mono">budget.resident-exceeded</code> asserts a fact about the{" "}
              <em>whole set</em> — &ldquo;the total exceeds the declared budget&rdquo; — not that any one
              span is removable. It still anchors on the largest resident contributor for reporting, and
              it still drives exit code 3. But its tokens are excluded from the chaff% numerator entirely,
              not partially: counting that anchor span would let one aggregate fact claim an entire file
              as chaff, which is exactly what &ldquo;no rule may claim a span larger than the text it
              identifies&rdquo; forbids. A structural finding can even exist with zero effect on chaff% for
              the same reason, when its span points at content that was never resident to begin with —{" "}
              <Link href="/case-study" prefetch={false} className="underline decoration-rule hover:text-amber">
                the case study
              </Link>{" "}
              has a real example: <code className="font-house-mono">memory.index-over-read-limit</code>{" "}
              fires on content past the read limit, which by definition is already in the{" "}
              <code className="font-house-mono">DROPPED</code> band, not the resident one — so that
              enforced finding contributes nothing to the numerator either.
            </dd>
          </div>
        </dl>
        <p className="mt-4 leading-relaxed text-ink/85">
          The absolute numerator is always printed beside the percentage — a bare ratio is a vanity
          metric. And the honest caveat, stated plainly rather than buried: chaff% is the share of your
          always-loaded tokens that chaff can point at a specific, evidence-backed reason to remove. It is
          not a quality score, and a 0% file can still be a bad file — it just means nothing in it cleared
          the enforced bar yet.
        </p>
      </section>
    </DocsPage>
  );
}
