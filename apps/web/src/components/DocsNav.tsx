import Link from "next/link";

const PAGES = [
  { href: "/docs", label: "overview" },
  { href: "/docs/quickstart", label: "quickstart" },
  { href: "/docs/concepts", label: "concepts" },
  { href: "/docs/rules", label: "rule tiers" },
  { href: "/docs/admission-pipeline", label: "admission pipeline" },
  { href: "/docs/failure-modes", label: "failure modes" },
  { href: "/docs/limitations", label: "limitations" },
] as const;

/**
 * Every /docs page's own nav — a flat, wrapping list rather than a fixed
 * sidebar, so it stays keyboard-reachable and legible down to a 320px
 * viewport without a separate mobile treatment (DESIGN-DIRECTION: "Keyboard
 * reachable, 320px readable").
 */
export function DocsNav({ current }: { current: string }): React.JSX.Element {
  return (
    <nav aria-label="docs" className="flex flex-wrap gap-x-4 gap-y-1 font-house-mono text-sm">
      {PAGES.map((p) => {
        const active = p.href === current;
        return (
          <Link
            key={p.href}
            href={p.href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            className={active ? "text-amber underline decoration-amber" : "text-ink/70 hover:text-amber"}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
