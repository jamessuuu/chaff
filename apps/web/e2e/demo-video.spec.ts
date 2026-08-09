import { expect, test } from "@playwright/test";

/**
 * DESIGN-DIRECTION.md: the demo recording is autoplay/muted/loop/playsinline
 * with a poster frame and no browser chrome, and `prefers-reduced-motion`
 * gets the poster frame plus a real link instead — implemented as a pure
 * CSS swap (globals.css) so it holds even with JavaScript disabled.
 */
test.describe("demo video @smoke", () => {
  test("the video has autoplay/muted/loop/playsinline and a poster, with no controls", async ({ page }) => {
    await page.goto("/");
    const video = page.locator("video.demo-video");
    await expect(video).toHaveAttribute("poster", "/demo/chaff-poster.png");
    await expect(video).toHaveAttribute("muted", "");
    await expect(video).toHaveAttribute("loop", "");
    await expect(video).toHaveAttribute("playsinline", "");
    await expect(video).toHaveAttribute("autoplay", "");
    await expect(video).not.toHaveAttribute("controls", "");

    const source = video.locator("source");
    await expect(source).toHaveAttribute("src", "/demo/chaff-demo.webm");

    // A real adjacent text alternative, not hidden in a caption.
    await expect(page.getByText(/A scripted run against the live site/)).toBeVisible();
  });

  test("prefers-reduced-motion shows the poster and a real link instead of autoplaying video", async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/");

    await expect(page.locator("video.demo-video")).toBeHidden();
    const fallback = page.locator(".demo-reduced-fallback");
    await expect(fallback).toBeVisible();
    await expect(fallback.getByRole("link", { name: "Watch the recording" })).toHaveAttribute(
      "href",
      "/demo/chaff-demo.webm"
    );
    await expect(fallback.locator("img")).toHaveAttribute("src", "/demo/chaff-poster.png");

    await context.close();
  });

  test("the poster and video files are real, non-empty assets", async ({ page }) => {
    // A plain request, not page.goto(): Chromium renders a media file URL as
    // its own native player page on navigation, which is not what this
    // check needs and is slow/flaky to wait on. A direct HTTP fetch is both.
    const posterResponse = await page.request.get("/demo/chaff-poster.png");
    expect(posterResponse.status()).toBe(200);
    expect(posterResponse.headers()["content-type"]).toBe("image/png");
    const posterBody = await posterResponse.body();
    expect(posterBody.length).toBeGreaterThan(1000);

    const videoResponse = await page.request.get("/demo/chaff-demo.webm");
    expect(videoResponse.status()).toBe(200);
    expect(videoResponse.headers()["content-type"]).toBe("video/webm");
    const videoBody = await videoResponse.body();
    expect(videoBody.length).toBeGreaterThan(10_000);
  });
});
