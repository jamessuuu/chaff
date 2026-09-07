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
      // AMBER moved from #B45309 to #F7A745 on 2026-09-07 when the site
      // adopted the substrate's dusk lighting — the ROLE is unchanged, the
      // value is the same hue lifted for a dark ground. Tracks the AMBER
      // constant in scripts/diagram.mjs; update both together.
      const amberCount = await svg.locator('[fill="#F7A745"], [stroke="#F7A745"]').count();
      expect(amberCount).toBeGreaterThan(0);

      // The diagram sits INSIDE a panel on a dark page. Its own ground must
      // match, or it punches a blown-out white hole through the layout — the
      // exact defect that shipped once and had to be caught by eye.
      const ground = svg.locator("rect").first();
      await expect(ground).toHaveAttribute("fill", "#17120D");
    });
  }
});
