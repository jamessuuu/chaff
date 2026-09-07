import Link from "next/link";

import { SITE } from "@/lib/site";
import { Attribution } from "./Attribution";

/**
 * BRAND-KIT requirement #3: on EVERY page — chip mark + "Built by James
 * Lorenz Santos" + link to the portfolio + link to the repo. No hire-me CTA
 * (PROGRAM.md D1) — this is identity, not advertising.
 *
 * The maker line is the shared attribution kit (attribution-kit v1): the chip mark
 * inline in currentColor, the portfolio and LinkedIn links with rel="me".
 * One system across every project, so it is verified rather than remembered.
 */
const footerLink =
  "inline-flex min-h-10 items-center rounded-[var(--radius-control)] px-2 transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 hover:text-amber";

export function Footer(): React.JSX.Element {
  return (
    <footer className="border-t border-rule bg-surface mt-0">
      <div className="mx-auto max-w-6xl px-6 py-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between text-sm text-ink-3">
        <Attribution linkClassName="text-ink-2 underline decoration-rule hover:text-amber" />
        <nav aria-label="chaff site links" className="-mx-2 flex flex-wrap items-center gap-x-1 gap-y-1 font-house-mono">
          <Link href="/" prefetch={false} className={footerLink}>
            chaff
          </Link>
          <Link href="/analyze" prefetch={false} className={footerLink}>
            analyze
          </Link>
          <Link href="/rules" prefetch={false} className={footerLink}>
            rules
          </Link>
          <Link href="/case-study" prefetch={false} className={footerLink}>
            case study
          </Link>
          <Link href="/docs" prefetch={false} className={footerLink}>
            docs
          </Link>
          <a href={SITE.repoUrl} className={footerLink}>
            repo ↗
          </a>
        </nav>
      </div>
    </footer>
  );
}
