import type { RuleEvidence, RuleTier } from "chaff/rules";

const TIER_LABEL: Record<RuleTier, string> = {
  enforced: "enforced",
  heuristic: "heuristic",
};

const EVIDENCE_LABEL: Record<RuleEvidence, string> = {
  measured: "measured",
  structural: "structural",
  unmeasured: "unmeasured",
};

/** Evidence is the honesty axis (SPEC §6): shown as a colored badge everywhere a rule appears. */
export function EvidenceBadge({ evidence }: { evidence: RuleEvidence }): React.JSX.Element {
  const color =
    evidence === "measured"
      ? "border-amber text-amber bg-amber-soft"
      : evidence === "structural"
        ? "border-ink text-ink bg-surface-2"
        : "border-rule text-ink/60 bg-surface";
  return (
    <span
      className={`inline-flex items-center rounded-[var(--radius-brand)] border px-2 py-0.5 font-house-mono text-xs ${color}`}
    >
      {EVIDENCE_LABEL[evidence]}
    </span>
  );
}

export function TierBadge({ tier }: { tier: RuleTier }): React.JSX.Element {
  return (
    <span className="inline-flex items-center rounded-[var(--radius-brand)] border border-rule px-2 py-0.5 font-house-mono text-xs text-ink/70">
      {TIER_LABEL[tier]}
    </span>
  );
}
