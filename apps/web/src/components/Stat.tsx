/** Shared stat tile — one labeled number on a raised surface. Used by the build-time case study, the client-side /analyze results, and the landing page's dogfood readout, so the same real number always looks the same everywhere it appears. */
export function Stat({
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
      className={`rounded-[var(--radius-brand)] p-4 shadow-[var(--edge-top),var(--elev-1)] ${
        highlight ? "bg-amber/12 ring-1 ring-amber/30" : "bg-surface-2"
      }`}
    >
      <p
        className={`font-house-mono text-[0.68rem] uppercase tracking-[0.1em] ${
          highlight ? "text-amber" : "text-ink-3"
        }`}
      >
        {label}
      </p>
      <p
        className={`mt-1.5 font-house-mono text-[1.9rem] font-medium leading-none tracking-[-0.03em] ${
          highlight ? "text-amber" : "text-ink"
        }`}
      >
        {value}
      </p>
      <p className="mt-2 text-xs leading-snug text-ink-3">{sub}</p>
    </div>
  );
}
