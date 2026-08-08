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

    await expect(page.getByRole("heading", { level: 1, name: "chaff" })).toBeVisible();
    await expect(
      page.getByText("Static analysis for CLAUDE.md, AGENTS.md and tool definitions.")
    ).toBeVisible();
    await expect(page.getByText("git clone")).toBeVisible();
    await expect(page.getByText("Resident vs. on-demand")).toBeVisible();
    // The honest count: some measured count is printed and explicitly
    // distinguished from the planned-but-unmeasured count (SPEC §6/§8 —
    // this build ships zero measured rules and must say so, not imply
    // otherwise).
    await expect(page.getByText("The honest count, today")).toBeVisible();
    await expect(page.getByText(/planned measured-rule candidates/)).toBeVisible();
  });
});
