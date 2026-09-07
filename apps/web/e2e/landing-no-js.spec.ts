import { expect, test } from "@playwright/test";

/**
 * SPEC §12 acceptance: "/" renders with JS disabled. It is a plain Server
 * Component with no client-side data fetching — this test proves that in a
 * real browser, not by inspecting source.
 */
test.describe("landing page renders with JavaScript disabled @smoke", () => {
  test.use({ javaScriptEnabled: false });

  test("name, tagline, install snippet, and the honest rule count all render", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);

    // The h1 is the CLAIM, not the brand name (2026-09-07 redesign): a
    // product page leads with what it found, and the number in it is
    // interpolated from the same build-time analyzer run the panel beside it
    // renders — so an h1 that says a percentage is itself a receipt. The
    // brand still identifies the page, from the header wordmark.
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toBeVisible();
    await expect(h1).toHaveText(/%\s+of this context file reloads on every single turn\./);
    await expect(page.locator("header").getByRole("link", { name: "chaff" })).toBeVisible();
    await expect(
      page.getByText("Static analysis for CLAUDE.md, AGENTS.md and tool definitions.")
    ).toBeVisible();
    await expect(page.getByText("git clone")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Resident vs\. on-demand vs\. dropped/ })).toBeVisible();
    // The honest count: some measured count is printed and explicitly
    // distinguished from the planned-but-unmeasured count (SPEC §6/§8 —
    // this build ships zero measured rules and must say so, not imply
    // otherwise).
    await expect(page.getByText("The honest count, today")).toBeVisible();
    await expect(page.getByText(/planned measured-rule candidates/)).toBeVisible();
  });

  test("the hero profile readout, the diagram, and the dogfood result all render with real numbers", async ({
    page,
  }) => {
    await page.goto("/");

    // Hero: a real profile readout (resident/on-demand/dropped), not prose
    // alone (DESIGN-DIRECTION: "one piece of evidence rendered at size").
    await expect(page.getByText("A real profile, not a mockup")).toBeVisible();
    await expect(page.getByText("resident", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("on-demand", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("dropped", { exact: true }).first()).toBeVisible();

    // The mechanism diagram is inline SVG with a real title/desc — server
    // rendered, so it is present with JavaScript disabled.
    const diagramTitle = page.locator("svg title#cbd-title");
    await expect(diagramTitle).toHaveText(/Resident, on-demand, and dropped tokens/);
    const diagramDesc = page.locator("svg desc#cbd-desc");
    await expect(diagramDesc).toHaveText(/real chaff analysis/);

    // The dogfood result (SPEC §11): this repo's own context set, 0 findings.
    await expect(page.getByText("chaff, on chaff")).toBeVisible();
    await expect(page.getByText("findings", { exact: true })).toBeVisible();
    await expect(page.getByText("0.0%")).toBeVisible();
  });

  test("docs are reachable from the landing page and the header", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "docs", exact: true }).first()).toHaveAttribute(
      "href",
      "/docs"
    );
  });
});
