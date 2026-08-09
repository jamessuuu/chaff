import type { Metadata } from "next";

import { AnalyzeClient } from "./AnalyzeClient";

export const metadata: Metadata = {
  title: "Analyze",
  description: "Paste or drop a CLAUDE.md / AGENTS.md and run the real chaff core in your browser. Nothing is uploaded.",
};

export default function AnalyzePage(): React.JSX.Element {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Analyze</h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-ink/80">
        Paste text, or drop files (or a whole folder). This is the same isomorphic core the CLI runs,
        executing in a Web Worker in this tab. Set-level analysis is supported: dropping a folder reproduces the
        CLI&rsquo;s resident/on-demand split.
      </p>

      <noscript>
        <p className="mt-8 border border-amber/50 bg-amber-soft rounded-[var(--radius-brand)] p-4 text-sm">
          This demo requires JavaScript. chaff&rsquo;s core runs entirely in a Web Worker in your browser
          (nothing is ever uploaded), which needs scripting enabled. Prefer a terminal? The chaff CLI does
          the same analysis (see the README for the current install path).
        </p>
      </noscript>

      <div className="mt-10">
        <AnalyzeClient />
      </div>
    </div>
  );
}
