import type { Metadata } from "next";
import Link from "next/link";

import { DocsPage } from "@/components/DocsPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Quickstart",
  description: "Five minutes: install, write a small context file with one real problem, run chaff, read the finding.",
};

export default function QuickstartPage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs/quickstart"
      title="Quickstart"
      dek="Five minutes, ending in a real finding on a file you write yourself — not a canned demo."
    >
      <Step n={1} title="Clone and build">
        <p className="leading-relaxed text-ink/85">
          chaff is pre-release and not on npm yet, so this step builds the workspace-local CLI instead of
          installing a package.
        </p>
        <Code>{`git clone ${SITE.repoUrl}
cd chaff
pnpm install
pnpm --filter chaff build`}</Code>
      </Step>

      <Step n={2} title="Write a small, deliberately imperfect CLAUDE.md">
        <p className="leading-relaxed text-ink/85">
          In a scratch directory (not this repo — anywhere is fine), create two files: a{" "}
          <code className="font-house-mono">CLAUDE.md</code> with one import that points at nothing and
          one version number in prose, plus the one doc it does import.
        </p>
        <Code>{`mkdir chaff-quickstart && cd chaff-quickstart
mkdir docs

cat > CLAUDE.md <<'EOF'
# Project notes

See @docs/style.md for house style.
See @docs/missing.md for the deploy checklist.

Deployed on build 1.4.2 last night.
EOF

cat > docs/style.md <<'EOF'
Use imperative sentences.
EOF`}</Code>
        <p className="leading-relaxed text-ink/85">
          <code className="font-house-mono">docs/missing.md</code> is never created — that is the point.
        </p>
      </Step>

      <Step n={3} title="Discover a config">
        <Code>{`node /path/to/chaff/packages/chaff/dist/cli/main.js init`}</Code>
        <p className="leading-relaxed text-ink/85">Real output from this exact scenario:</p>
        <Code>{`chaff.config.json written · 1 discovered:
  CLAUDE.md`}</Code>
        <p className="leading-relaxed text-ink/85">
          <code className="font-house-mono">chaff init</code> writes{" "}
          <code className="font-house-mono">chaff.config.json</code> by discovery — it found one entry
          point (this directory&rsquo;s <code className="font-house-mono">CLAUDE.md</code>) and declared
          it as the <code className="font-house-mono">session</code> set, harness{" "}
          <code className="font-house-mono">claude-code</code>, gate{" "}
          <code className="font-house-mono">enforced</code>.
        </p>
      </Step>

      <Step n={4} title="Analyze">
        <Code>{`node /path/to/chaff/packages/chaff/dist/cli/main.js analyze --today 2026-08-09`}</Code>
        <p className="leading-relaxed text-ink/85">Real output — nothing here is invented:</p>
        <Code>{`chaff · set "session" · o200k_base

RESIDENT   41 ref tok (o200k_base) · 2 files
  CLAUDE.md  41  (@imports 4)
CHAFF      5 / 41 ref tok (o200k_base) = 12.2% · enforced findings only, spans deduped
UNVERIFIED 5 ref tok (o200k_base) flagged by heuristics — excluded from the score above

FINDINGS (2)
  import.broken-target  [enforced · structural · high]  resident  CLAUDE.md:4:5
    @docs/missing.md — import target not found: docs/missing.md
  stale.version-pin  [heuristic · unmeasured · low]  resident  CLAUDE.md:6:19
    pinned version "1.4.2" in prose — build/version pins go stale silently; state the behavior or
    move the pin into tool-owned config

exit code: 1`}</Code>
        <p className="leading-relaxed text-ink/85">
          Exit code 1 because the default gate (<code className="font-house-mono">--fail-on enforced</code>
          ) blocks on the one <strong>enforced</strong> finding —{" "}
          <Link
            href="/rules/import.broken-target"
            prefetch={false}
            className="underline decoration-rule hover:text-amber"
          >
            import.broken-target
          </Link>
          . The version-pin finding is tier <strong>heuristic</strong>, so it is reported and excluded
          from the chaff% score (the <code className="font-house-mono">UNVERIFIED</code> line), but it
          does not fail the build by default.
        </p>
      </Step>

      <Step n={5} title="Read the finding, offline">
        <Code>{`node /path/to/chaff/packages/chaff/dist/cli/main.js explain import.broken-target`}</Code>
        <Code>{`import.broken-target · enforced · structural · high

CLAIM
  An @-import names a target file that does not exist, so content the author
  expects to be resident never loads.

RATIONALE
  Claude Code inlines @path/to/import references (relative and absolute) at
  launch, skipping code spans and fenced code blocks
  (code.claude.com/docs/en/memory). A missing target fails silently from the
  author's point of view.

FIX
  Fix the path, or remove the import if the target is gone for good
  (mechanical: remove the dead import line).

STATUS
  structural: a deterministic fact about the artifact that asserts nothing
  about behavior, so it needs no eval (SPEC §6).`}</Code>
        <p className="leading-relaxed text-ink/85">
          Fix it either way and re-run <code className="font-house-mono">analyze</code>: delete the
          <code className="font-house-mono"> @docs/missing.md</code> line, or write the file. Either fix
          drops the finding count to one (the heuristic, non-blocking version pin) and exits 0.
        </p>
      </Step>

      <section>
        <h2 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Next</h2>
        <p className="mt-3 leading-relaxed text-ink/80">
          <Link href="/docs/concepts" prefetch={false} className="underline decoration-rule hover:text-amber">
            Concepts
          </Link>{" "}
          explains what <code className="font-house-mono">RESIDENT</code> and the chaff% line actually
          mean.{" "}
          <Link href="/docs/rules" prefetch={false} className="underline decoration-rule hover:text-amber">
            Rule tiers
          </Link>{" "}
          explains why one finding blocked the build and the other did not. Or skip straight to{" "}
          <Link href="/analyze" prefetch={false} className="underline decoration-rule hover:text-amber">
            /analyze
          </Link>{" "}
          to try this in a browser tab instead of a terminal.
        </p>
      </section>
    </DocsPage>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section>
      <h2 className="font-house-mono text-sm font-semibold">
        <span className="text-amber">{String(n)}.</span> {title}
      </h2>
      <div className="mt-3 grid gap-3">{children}</div>
    </section>
  );
}

function Code({ children }: { children: string }): React.JSX.Element {
  return (
    <pre className="overflow-x-auto rounded-[var(--radius-brand)] border border-rule bg-white/60 p-4 font-house-mono text-sm leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}
