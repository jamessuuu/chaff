import Image from "next/image";
import Link from "next/link";

/**
 * Static top nav — no client JS required, renders identically with JS
 * disabled. `prefetch={false}` on every link: `output: "export"` does not
 * emit the RSC payload files App Router prefetching wants, so on a plain
 * static host prefetch requests just 404 — full navigation on click still
 * works normally either way.
 */
export function Header(): React.JSX.Element {
  return (
    <header className="border-b border-rule">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link href="/" prefetch={false} className="flex items-center gap-2 sm:gap-3 group shrink-0">
          <Image src="/brand/glyph.svg" alt="chaff" width={28} height={28} priority />
          <span className="font-house-mono text-lg tracking-tight group-hover:text-amber">chaff</span>
        </Link>
        <nav
          aria-label="primary"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-5 font-house-mono text-sm"
        >
          <Link href="/analyze" prefetch={false} className="hover:text-amber">
            analyze
          </Link>
          <Link href="/rules" prefetch={false} className="hover:text-amber">
            rules
          </Link>
          <Link href="/case-study" prefetch={false} className="hover:text-amber">
            case study
          </Link>
          <Link href="/docs" prefetch={false} className="hover:text-amber">
            docs
          </Link>
        </nav>
      </div>
    </header>
  );
}
