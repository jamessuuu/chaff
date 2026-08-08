/**
 * Site-wide constants (BRAND-KIT: footer + README lockup on every page).
 * One source so the repo/portfolio links can never drift page to page.
 */
export const SITE = {
  name: "chaff",
  tagline:
    "Static analysis for CLAUDE.md, AGENTS.md and tool definitions. Every enforced rule ships with the eval that measured its effect on behavior.",
  repoUrl: "https://github.com/jamessuuu/chaff",
  portfolioUrl: "https://agentjames.vercel.app",
  authorName: "James Lorenz Santos",
  /** The exact line the /analyze privacy claim links to — kept in sync by e2e (footer + analyze page). */
  workerSourceUrl: "https://github.com/jamessuuu/chaff/blob/main/apps/web/src/app/analyze/worker.ts",
} as const;
