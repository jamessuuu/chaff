import { expect, test } from "@playwright/test";

/** BRAND-KIT: chip mark + "Built by James Lorenz Santos" + portfolio + repo link on EVERY page, plus the favicon. */
const ROUTES = [
  "/",
  "/analyze",
  "/rules",
  "/case-study",
  "/rules/import.broken-target",
  "/docs",
  "/docs/quickstart",
  "/docs/concepts",
  "/docs/rules",
  "/docs/admission-pipeline",
  "/docs/failure-modes",
  "/docs/limitations",
];

test.describe("footer + favicon present on every route @smoke", () => {
  for (const route of ROUTES) {
    test(route, async ({ page }) => {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);

      const favicon = page.locator('link[rel="icon"]');
      await expect(favicon).toHaveAttribute("href", "/brand/favicon.svg");

      const footer = page.locator("footer");
      await expect(footer.getByText("Built by")).toBeVisible();
      await expect(footer.getByRole("link", { name: "James Lorenz Santos" })).toHaveAttribute(
        "href",
        "https://agentjames.vercel.app"
      );
      await expect(footer.getByRole("link", { name: /repo/ })).toHaveAttribute(
        "href",
        "https://github.com/jamessuuu/chaff"
      );

      // No hire-me CTA anywhere (PROGRAM.md D1).
      await expect(page.getByText(/hire me/i)).toHaveCount(0);
      await expect(page.getByText(/available for work/i)).toHaveCount(0);
    });
  }
});
