import type { Result, SetResult } from "chaff";

import { FindingCard } from "@/components/FindingCard";

function fmt(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function SetSummary({ set, tokenizer }: { set: SetResult; tokenizer: string }): React.JSX.Element {
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="resident" value={fmt(set.profile.resident.tokens)} sub={`${String(set.profile.resident.files)} file(s)`} />
        <Stat label="on-demand" value={fmt(set.profile.onDemand.tokens)} sub={`${String(set.profile.onDemand.files)} file(s)`} />
        <Stat label="dropped" value={fmt(set.profile.dropped.tokens)} sub="past a read limit" />
        <Stat
          label="chaff %"
          value={`${set.score.chaffPct.toFixed(1)}%`}
          sub={`${fmt(set.score.chaffTokens)} / ${fmt(set.score.residentTokens)} tok`}
          highlight
        />
      </div>
      {set.score.unverifiedTokens > 0 && (
        <p className="text-sm text-ink/70">
          {fmt(set.score.unverifiedTokens)} ref tok ({tokenizer}) flagged by heuristics — excluded from
          the chaff score above (Decision 6).
        </p>
      )}

      <div>
        <h3 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
          Findings ({String(set.findings.length)})
        </h3>
        {set.findings.length === 0 ? (
          <p className="mt-3 text-sm text-ink/60">Clean — no findings in set &ldquo;{set.id}&rdquo;.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {set.findings.map((f, i) => (
              <FindingCard key={`${f.ruleId}-${String(i)}`} f={f} />
            ))}
          </ul>
        )}
      </div>

      {set.notAnalyzed.length > 0 && (
        <div>
          <h3 className="font-house-mono text-xs uppercase tracking-widest text-ink/60">
            Not analyzed ({String(set.notAnalyzed.length)})
          </h3>
          <ul className="mt-3 grid gap-2 text-sm text-ink/70">
            {set.notAnalyzed.map((n) => (
              <li key={n.path} className="font-house-mono">
                {n.path} — {n.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}): React.JSX.Element {
  return (
    <div
      className={`border rounded-[var(--radius-brand)] p-4 ${highlight ? "border-amber/50 bg-amber-soft" : "border-rule bg-white/50"}`}
    >
      <p className={`font-house-mono text-xs uppercase tracking-widest ${highlight ? "text-amber" : "text-ink/60"}`}>
        {label}
      </p>
      <p className="mt-1 font-house-mono text-2xl font-semibold">{value}</p>
      <p className="text-xs text-ink/60">{sub}</p>
    </div>
  );
}

export function ResultSummary({ result }: { result: Result }): React.JSX.Element {
  return (
    <div className="grid gap-10">
      {result.sets.map((set) => (
        <SetSummary key={set.id} set={set} tokenizer={result.tokenizer} />
      ))}
    </div>
  );
}
