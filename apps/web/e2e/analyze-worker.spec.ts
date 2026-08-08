import { expect, test, type Request } from "@playwright/test";

/**
 * SPEC §10/§12: /analyze runs the real core in a Web Worker and produces
 * real findings, and the privacy claim ("nothing is uploaded") is verifiable
 * in the Network tab — this test IS that verification, automated: every
 * network request fired during the analysis is inspected and none may be a
 * body-carrying request or a cross-origin one (the only requests allowed are
 * same-origin GETs for the worker's own JS chunks).
 */
test.describe("worker analysis @smoke", () => {
  test("a pasted file with a version pin produces a real finding, with nothing uploaded", async ({ page }) => {
    await page.goto("/analyze");

    const requestsDuringAnalysis: Request[] = [];
    page.on("request", (req) => {
      requestsDuringAnalysis.push(req);
    });

    await page
      .getByPlaceholder("Paste your CLAUDE.md / AGENTS.md content here…")
      .fill("Deployed on build 1.2.3 last night. Everything since has been smooth.\n");
    await page.getByRole("button", { name: "Analyze paste" }).click();

    // The worker posts a result asynchronously; wait for the real finding.
    await expect(page.getByText("stale.version-pin").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/pinned version "1\.2\.3" in prose/)).toBeVisible();
    await expect(page.getByText(/^resident$/).first()).toBeVisible();

    const origin = new URL(page.url()).origin;
    const offenders = requestsDuringAnalysis.filter((req) => {
      const sameOrigin = req.url().startsWith(origin) || req.url().startsWith("blob:");
      const readOnly = req.method() === "GET";
      return !(sameOrigin && readOnly);
    });
    expect(offenders.map((r) => `${r.method()} ${r.url()}`)).toEqual([]);
  });
});
