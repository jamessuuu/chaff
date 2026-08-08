import { expect, test } from "@playwright/test";

/**
 * SPEC §6/§12: a `plannedMeasured` rule must render its honest "not yet
 * measured" state — never imply it already gates or reports anything.
 */
test.describe("planned-measured rule detail page @smoke", () => {
  test("/rules/resident.on-demand-knowledge shows the not-yet-measured state", async ({ page }) => {
    await page.goto("/rules/resident.on-demand-knowledge");

    await expect(page.getByRole("heading", { name: "resident.on-demand-knowledge" })).toBeVisible();
    await expect(page.getByText("Not yet measured")).toBeVisible();
    await expect(page.getByText(/no committed eval/)).toBeVisible();
    await expect(page.getByText(/reports nothing and gates nothing/).first()).toBeVisible();
    await expect(page.getByText("heuristic", { exact: true }).first()).toBeVisible();
  });

  test("a structural rule explains it needs no eval", async ({ page }) => {
    await page.goto("/rules/import.broken-target");
    await expect(page.getByText(/needs no eval/)).toBeVisible();
  });
});
