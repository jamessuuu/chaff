import Image from "next/image";
import Link from "next/link";

import { SITE } from "@/lib/site";

/**
 * BRAND-KIT requirement #3: on EVERY page — chip mark + "Built by James
 * Lorenz Santos" + link to the portfolio + link to the repo. No hire-me CTA
 * (PROGRAM.md D1) — this is identity, not advertising.
 */
export function Footer(): React.JSX.Element {
  return (
    <footer className="border-t border-rule mt-16">
      <div className="mx-auto max-w-4xl px-6 py-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between text-sm text-ink/70">
        <div className="flex items-center gap-3">
          <Image src="/brand/mark-16.svg" alt="" width={20} height={20} aria-hidden="true" />
          <span>
            Built by{" "}
            <a href={SITE.portfolioUrl} className="text-ink hover:text-amber underline decoration-rule">
              {SITE.authorName}
            </a>
          </span>
        </div>
        <nav aria-label="chaff site links" className="flex flex-wrap items-center gap-x-5 gap-y-2 font-house-mono">
          <Link href="/" prefetch={false} className="hover:text-amber">
            chaff
          </Link>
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
          <a href={SITE.repoUrl} className="hover:text-amber">
            repo ↗
          </a>
          <a href={SITE.portfolioUrl} className="hover:text-amber">
            agentjames.vercel.app ↗
          </a>
        </nav>
      </div>
    </footer>
  );
}
