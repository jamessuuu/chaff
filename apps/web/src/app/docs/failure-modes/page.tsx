import type { Metadata } from "next";
import Link from "next/link";

import { DocsPage } from "@/components/DocsPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Failure modes",
  description: "What chaff does when an entry is missing, a schema is malformed, or a run goes wrong — the exit code for each.",
};

interface Row {
  situation: string;
  contract: React.ReactNode;
}

const ROWS: Row[] = [
  {
    situation: "A declared entry is missing or unreadable",
    contract: (
      <>
        Exit 2, no score printed. A partial score is a wrong score — chaff would rather tell you nothing
        than tell you a number computed from an incomplete set.
      </>
    ),
  },
  {
    situation: "A glob matches nothing",
    contract: (
      <>
        A warning, with the pattern echoed back — not an error. An empty{" "}
        <code className="font-house-mono">.claude/rules/</code> directory is normal, not a mistake.
      </>
    ),
  },
  {
    situation: "Unparseable markdown or invalid YAML frontmatter",
    contract: (
      <>
        That entry becomes <code className="font-house-mono">kind: unknown</code>, excluded from the
        score denominator, and listed under &ldquo;not analyzed&rdquo; with the reason stated.
      </>
    ),
  },
  {
    situation: "Unrecognized JSON shape in a tool-defs entry",
    contract: <>Skipped, with the sniffer&rsquo;s reason printed. Never guessed.</>,
  },
  {
    situation: "An @-import target is missing, cyclic, or past 4 hops",
    contract: (
      <>
        The matching <code className="font-house-mono">import.*</code> structural finding fires. A cycle
        is broken at the first repeat; each file is counted once regardless of how many times it is
        imported.
      </>
    ),
  },
  {
    situation: "An @-import sits inside a code span or fenced code block",
    contract: (
      <>Not an import — matches Claude Code&rsquo;s own documented behavior. Pinned by fixture both ways.</>
    ),
  },
  {
    situation: "An @-import resolves outside the set root",
    contract: (
      <>
        Resolved and materialized, but marked <code className="font-house-mono">external: true</code> and
        counted separately from the resident total — Claude Code gates these behind an approval dialog, so
        they may not actually be resident in practice.
      </>
    ),
  },
  {
    situation: "A date-relative rule runs with no --today",
    contract: (
      <>
        Uses the system date and prints it. Committed fixtures always pin{" "}
        <code className="font-house-mono">--today</code> so their output stays reproducible forever.
      </>
    ),
  },
  {
    situation: "The calibration manifest is missing the requested model",
    contract: (
      <>
        The Claude-count band is omitted; ref tokens still print. A warning names the manifest date.
        chaff never extrapolates a ratio it has not measured.
      </>
    ),
  },
  {
    situation: "--tokenizer anthropic is requested without a key, offline, or rate-limited",
    contract: (
      <>
        Falls back to <code className="font-house-mono">o200k_base</code>, with a printed downgrade line
        and a non-zero warning count — never a silent substitution.
      </>
    ),
  },
  {
    situation: "The set exceeds 5 MB or 500 entries",
    contract: <>Hard stop, exit 4. This is a context set, not a codebase.</>,
  },
  {
    situation: "A file is too large for the browser Worker",
    contract: (
      <>
        Per-file 2 MB cap, the message names the file. The page never freezes the main thread while it
        decides.
      </>
    ),
  },
  {
    situation: "Same input, different OS (CRLF/BOM/path separators)",
    contract: (
      <>
        Identical findings and identical byte offsets after normalization — pinned by the determinism
        eval.
      </>
    ),
  },
  {
    situation: "A measured rule's evidence goes stale",
    contract: (
      <>
        CI fails. chaff never silently keeps claiming a behavioral delta it can no longer support with a
        fresh run.
      </>
    ),
  },
];

export default function FailureModesPage(): React.JSX.Element {
  return (
    <DocsPage
      current="/docs/failure-modes"
      title="Failure modes"
      dek="The ugly paths, named on purpose (SPEC §9) — what chaff does when an input is bad, ambiguous, or missing, rather than guessing quietly."
    >
      <section>
        <ul className="grid gap-4">
          {ROWS.map((r) => (
            <li key={r.situation} className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-4">
              <p className="font-house-mono text-sm font-semibold text-ink">{r.situation}</p>
              <p className="mt-2 text-sm leading-relaxed text-ink/80">{r.contract}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Exit codes</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          Load-bearing for CI. <code className="font-house-mono">1</code> and{" "}
          <code className="font-house-mono">3</code> look similar (both mean &ldquo;something is
          wrong&rdquo;) but are deliberately distinct — different owner, different fix.
        </p>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-rule text-left font-house-mono text-xs uppercase tracking-widest text-ink/60">
              <th className="py-2 pr-4">Code</th>
              <th className="py-2 pr-4">Meaning</th>
              <th className="py-2">Who fixes it</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <ExitRow code="0" meaning="Clean — no findings at or above the gate." owner="Nobody — nothing to do." />
            <ExitRow
              code="1"
              meaning="Findings at/above the gate (--fail-on, default enforced)."
              owner="Whoever owns the context file: fix the finding, or ignore/fail-on it deliberately if it's a false positive."
            />
            <ExitRow
              code="2"
              meaning="Input/parse failure — a declared entry is missing or unreadable."
              owner="Whoever owns the config or context files: fix the path or the file."
            />
            <ExitRow
              code="3"
              meaning="Resident-token budget exceeded."
              owner="Whoever owns the budget: move content on-demand, or raise the budget deliberately."
            />
            <ExitRow
              code="4"
              meaning="Usage/config error — bad flag, invalid config, a budget with no model named, an unknown rule id."
              owner="Whoever invoked chaff: fix the CLI call or the config."
            />
            <ExitRow
              code="5"
              meaning="Internal error — a bug in chaff itself."
              owner={
                <>
                  chaff&rsquo;s maintainer — please{" "}
                  <a
                    href={`${SITE.repoUrl}/blob/main/SECURITY.md`}
                    className="underline decoration-rule hover:text-amber"
                  >
                    report it
                  </a>
                  .
                </>
              }
            />
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Cost safety</h2>
        <p className="mt-3 leading-relaxed text-ink/85">
          The product itself makes zero model calls at any traffic level and has zero server functions, so
          the abuse-case numbers are zero and there is no rate limiter to design. The repo&rsquo;s eval
          tooling (
          <Link
            href="/docs/admission-pipeline"
            prefetch={false}
            className="underline decoration-rule hover:text-amber"
          >
            the admission pipeline
          </Link>
          ) is the only key path in the whole codebase, and it is local-only with per-run and
          program-wide USD caps that never run in CI.
        </p>
      </section>
    </DocsPage>
  );
}

function ExitRow({ code, meaning, owner }: { code: string; meaning: string; owner: React.ReactNode }): React.JSX.Element {
  return (
    <tr className="border-b border-rule last:border-b-0">
      <td className="py-3 pr-4 font-house-mono font-semibold text-ink">{code}</td>
      <td className="py-3 pr-4 leading-relaxed text-ink/85">{meaning}</td>
      <td className="py-3 leading-relaxed text-ink/70">{owner}</td>
    </tr>
  );
}
