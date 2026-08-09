/** Shared stat tile — one labeled number in a bordered box. Used by the build-time case study, the client-side /analyze results, and the landing page's hero readout, so the same real number always looks the same everywhere it appears. */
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
