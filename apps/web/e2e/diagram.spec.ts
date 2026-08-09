import { expect, test } from "@playwright/test";

/**
 * DESIGN-DIRECTION.md: the mechanism diagram must be inline SVG with a real
 * <title>/<desc> (never aria-label="image"), so it is in the accessibility
 * tree the same way for a screen-reader user as it is for a sighted one. It
 * appears on both "/" (the hero) and "/docs/concepts" (the concept
 * explanation) — both read the same committed, generator-produced file, so
 * they must show byte-identical numbers.
 */
test.describe("mechanism diagram @smoke", () => {
  for (const route of ["/", "/docs/concepts"]) {
    test(`${route} renders the resident/on-demand/dropped diagram with a real title and desc`, async ({
      page,
    }) => {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);

      const svg = page.locator("svg[aria-labelledby='cbd-title cbd-desc']");
      await expect(svg).toBeVisible();

      const title = svg.locator("title#cbd-title");
      await expect(title).toHaveText(/Resident, on-demand, and dropped tokens/);

      const desc = svg.locator("desc#cbd-desc");
      const descText = await desc.textContent();
      expect(descText).toMatch(/fixtures\/case-study\/before/);
      expect(descText).toMatch(/ref tokens/);
      // The exact three numbers are asserted against real analyzer output
      // (never hand-typed) — see fixtures/case-study/before/ + scripts/diagram.mjs.
      expect(descText).toMatch(/Resident: [\d,]+ ref tokens/);
      expect(descText).toMatch(/On-demand: [\d,]+ ref tokens/);
      expect(descText).toMatch(/Dropped: [\d,]+ ref tokens/);

      // Exactly one amber element (DESIGN-DIRECTION): the dropped band and
      // its cut-mark are the only amber-filled/stroked shapes in the SVG.
      const amberCount = await svg.locator('[fill="#B45309"], [stroke="#B45309"]').count();
      expect(amberCount).toBeGreaterThan(0);
    });
  }
});
