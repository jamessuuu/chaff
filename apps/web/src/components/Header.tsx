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
      <div className="mx-auto max-w-4xl px-6 py-5 flex items-center justify-between">
        <Link href="/" prefetch={false} className="flex items-center gap-3 group">
          <Image src="/brand/glyph.svg" alt="chaff" width={28} height={28} priority />
          <span className="font-house-mono text-lg tracking-tight group-hover:text-amber">chaff</span>
        </Link>
        <nav aria-label="primary" className="flex items-center gap-5 font-house-mono text-sm">
          <Link href="/analyze" prefetch={false} className="hover:text-amber">
            analyze
          </Link>
          <Link href="/rules" prefetch={false} className="hover:text-amber">
            rules
          </Link>
          <Link href="/case-study" prefetch={false} className="hover:text-amber">
            case study
          </Link>
        </nav>
      </div>
    </header>
  );
}
