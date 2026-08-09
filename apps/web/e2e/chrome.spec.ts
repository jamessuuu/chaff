import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";

/** Reads an href off a locator, failing loudly instead of asserting non-null. */
async function requireHref(locator: Locator): Promise<string> {
  const href = await locator.getAttribute("href");
  if (href === null) {
    throw new Error("expected an href attribute to be present");
  }
  return href;
}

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
    test(route, async ({ page, request }) => {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);

      // BRAND-KIT icon hierarchy (2026-08-09): the favicon is chaff's OWN
      // compact glyph (sieve line, amber fragment lifting off), not the
      // agentjames chip — the chip stays the maker's mark in the footer.
      const favicon = page.locator('link[rel="icon"][type="image/svg+xml"]');
      await expect(favicon).toHaveAttribute("href", "/brand/favicon.svg");

      // DOM presence isn't enough — confirm the icon link actually resolves.
      const faviconHref = await requireHref(favicon);
      const faviconResponse = await request.get(new URL(faviconHref, page.url()).toString());
      expect(faviconResponse.status()).toBe(200);
      expect(faviconResponse.headers()["content-type"]).toContain("svg");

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

test.describe("full icon family resolves @smoke", () => {
  test("apple-touch-icon and web manifest are present and fetchable", async ({ page, request }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);

    const appleIcon = page.locator('link[rel="apple-touch-icon"]');
    await expect(appleIcon).toHaveAttribute("href", "/brand/apple-touch-icon.png");
    const appleIconHref = await requireHref(appleIcon);
    const appleIconResponse = await request.get(new URL(appleIconHref, page.url()).toString());
    expect(appleIconResponse.status()).toBe(200);
    expect(appleIconResponse.headers()["content-type"]).toContain("image/png");

    const manifestLink = page.locator('link[rel="manifest"]');
    await expect(manifestLink).toHaveAttribute("href", "/manifest.webmanifest");
    const manifestHref = await requireHref(manifestLink);
    const manifestResponse = await request.get(new URL(manifestHref, page.url()).toString());
    expect(manifestResponse.status()).toBe(200);
    const manifestBody = (await manifestResponse.json()) as { icons: { src: string }[] };
    expect(manifestBody.icons.map((i) => i.src)).toEqual(["/brand/icon-192.png", "/brand/icon-512.png"]);

    const maskIcon = page.locator('link[rel="mask-icon"]');
    await expect(maskIcon).toHaveAttribute("href", "/brand/icon-maskable.svg");
  });
});
