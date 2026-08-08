import Link from "next/link";

import type { Finding } from "chaff";

import { EvidenceBadge, TierBadge } from "@/components/RuleBadge";

/** Shared finding presentation — used by the build-time case study and the client-side /analyze results. No server-only dependencies (safe in a client bundle). */
export function FindingCard({ f }: { f: Finding }): React.JSX.Element {
  return (
    <li className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/rules/${f.ruleId}`} prefetch={false} className="font-house-mono text-sm font-semibold hover:text-amber">
          {f.ruleId}
        </Link>
        <TierBadge tier={f.tier} />
        <EvidenceBadge evidence={f.evidence} />
        <span className="font-house-mono text-xs text-ink/50">
          {f.file}:{f.span.startLine}:{f.span.startCol}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink/80">{f.message}</p>
    </li>
  );
}
