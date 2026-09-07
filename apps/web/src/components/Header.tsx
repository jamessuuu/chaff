import Image from "next/image";
import Link from "next/link";

/**
 * Static top nav — no client JS required, renders identically with JS
 * disabled. `prefetch={false}` on every link: `output: "export"` does not
 * emit the RSC payload files App Router prefetching wants, so on a plain
 * static host prefetch requests just 404 — full navigation on click still
 * works normally either way.
 *
 * Sticky, on the dusk substrate, with a hairline that separates it from the
 * hero's ambient wash rather than sitting on top of nothing.
 */
export function Header(): React.JSX.Element {
  const link =
    "inline-flex min-h-9 items-center rounded-[var(--radius-control)] px-2 sm:px-2.5 text-ink-2 transition-[color,background-color] duration-[var(--dur-fast)] ease-brand hover:bg-surface-2 hover:text-ink";

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/90">
      <div className="mx-auto flex min-h-[60px] max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 sm:px-6">
        <Link
          href="/"
          prefetch={false}
          className="group flex min-h-10 shrink-0 items-center gap-2.5 rounded-[var(--radius-control)] pr-1"
        >
          <Image src="/brand/glyph-inv.svg" alt="chaff" width={26} height={26} priority className="rounded-[5px]" />
          <span className="font-house-mono text-[1.0625rem] tracking-tight transition-colors duration-[var(--dur-fast)] group-hover:text-amber">
            chaff
          </span>
        </Link>

        <span className="hidden rounded-full bg-surface-2 px-2 py-1.5 font-house-mono text-[0.6875rem] uppercase tracking-[0.08em] text-ink-3 shadow-[var(--edge-top)] sm:inline-block">
          v1.0.0-rc.1
        </span>

        <nav aria-label="primary" className="ml-auto flex items-center gap-0.5 font-house-mono text-[0.8125rem] sm:text-sm">
          <Link href="/analyze" prefetch={false} className={link}>
            analyze
          </Link>
          <Link href="/rules" prefetch={false} className={link}>
            rules
          </Link>
          <Link href="/case-study" prefetch={false} className={`${link} hidden sm:inline-flex`}>
            case study
          </Link>
          <Link href="/docs" prefetch={false} className={link}>
            docs
          </Link>
        </nav>
      </div>
    </header>
  );
}
