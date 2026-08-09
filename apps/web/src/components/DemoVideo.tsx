/**
 * Demo recording (DESIGN-DIRECTION.md #3): a scripted Playwright run against
 * the REAL deployed site (scripts/record-demo.mjs), never a screencast of a
 * person clicking. Autoplay/muted/loop/playsinline, no browser chrome (no
 * `controls`), a poster frame so it never looks broken before it loads.
 * `prefers-reduced-motion` gets the poster frame and a link, never an
 * autoplaying video (see the CSS rules in globals.css — this is a pure-CSS
 * swap, so it holds even with JavaScript disabled).
 *
 * The video is muted, looping, and fully described by the adjacent prose
 * the caller renders next to this component — nothing in the recording is
 * load-bearing information a screen-reader user would miss, so the video
 * itself is hidden from assistive tech rather than announced as an
 * undescribed, unpausable, autoplaying media element.
 */
export function DemoVideo(): React.JSX.Element {
  return (
    <div>
      <video
        className="demo-video w-full border border-rule rounded-[var(--radius-brand)] bg-white/40"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster="/demo/chaff-poster.png"
        aria-hidden="true"
      >
        <source src="/demo/chaff-demo.webm" type="video/webm" />
      </video>
      <div className="demo-reduced-fallback border border-rule rounded-[var(--radius-brand)] bg-white/40 p-6 text-center">
        <img
          src="/demo/chaff-poster.png"
          alt="chaff's /analyze page, before the recorded run starts"
          className="mx-auto max-w-full border border-rule"
        />
        <p className="mt-4 text-sm text-ink/70">
          Your system requests reduced motion, so autoplay is off.{" "}
          <a href="/demo/chaff-demo.webm" className="underline decoration-rule hover:text-amber">
            Watch the recording
          </a>{" "}
          (webm, plays on click, still muted and silent).
        </p>
      </div>
    </div>
  );
}
