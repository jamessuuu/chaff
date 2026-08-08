/**
 * The /analyze Web Worker (SPEC §10). Everything the analysis needs runs
 * here, off the main thread, entirely inside the visitor's browser — no
 * `fetch`, no `XMLHttpRequest`, nothing sent anywhere. Open your Network tab
 * during an analysis: this file is the whole story.
 *
 * The `import("chaff/browser")` below is DYNAMIC and deliberately placed
 * inside the message handler, not at module scope: `chaff/browser` pulls in
 * the o200k_base rank table (`gpt-tokenizer`), the app's single largest
 * asset. A dynamic import here means that table loads as its own chunk, on
 * first use, and — because no other file in this app imports "chaff" or
 * "chaff/browser" as a VALUE (only `import type`, erased at compile time,
 * and "chaff/rules", which never touches the tokenizer) — it never enters
 * the landing (`/`) or `/analyze` page bundle. The measured gzipped size of
 * this chunk is in the README (`pnpm --filter @chaff/web measure:worker`).
 */
import type { AnalyzeRequest, AnalyzeResponse } from "./protocol";

function errorMessage(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return String(err);
}

function systemTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

// `postMessage` crosses an untyped runtime boundary — treat `event.data` as
// `unknown` and narrow for real, rather than trusting a type annotation
// nothing actually enforces at runtime.
function isAnalyzeRequest(data: unknown): data is AnalyzeRequest {
  return typeof data === "object" && data !== null && (data as { kind?: unknown }).kind === "analyze";
}

self.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (!isAnalyzeRequest(event.data)) return;
  void handle(event.data);
});

async function handle(req: AnalyzeRequest): Promise<void> {
  const today = req.today ?? systemTodayIso();
  try {
    const { buildBrowserContextSet, analyzeSets } = await import("chaff/browser");
    const set = buildBrowserContextSet(req.files, { harness: "claude-code", id: "analyze" });
    const result = analyzeSets([set], { today });
    const response: AnalyzeResponse = { kind: "result", requestId: req.requestId, ok: true, result, today };
    postMessage(response);
  } catch (err) {
    const response: AnalyzeResponse = {
      kind: "result",
      requestId: req.requestId,
      ok: false,
      error: errorMessage(err),
    };
    postMessage(response);
  }
}
