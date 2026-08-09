"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Result } from "chaff";

import { ResultSummary } from "@/components/ResultSummary";

import {
  pickDirectory,
  readDataTransfer,
  readFileList,
  supportsDirectoryPicker,
  type PickedFile,
  type ReadOutcome,
} from "./read-files";
import type { AnalyzeRequest, AnalyzeResponse } from "./protocol";

type Status = "idle" | "reading" | "analyzing" | "done" | "error";

const DEFAULT_PASTE = "";
const DEFAULT_PASTE_NAME = "CLAUDE.md";

export function AnalyzeClient(): React.JSX.Element {
  const [pasteText, setPasteText] = useState(DEFAULT_PASTE);
  const [pasteName, setPasteName] = useState(DEFAULT_PASTE_NAME);
  const [pickedFiles, setPickedFiles] = useState<PickedFile[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  // Starts false (matching the server-rendered markup — `window` does not
  // exist during prerendering) and flips after mount. Checking the real
  // browser feature directly in the render body would make the first
  // client render disagree with the prerendered HTML whenever the visitor's
  // browser DOES support the File System Access API (React hydration error
  // #418) — this is the standard fix: server and first client paint must
  // agree, so the enhancement can only reveal itself after mount.
  const [canPickDirectory, setCanPickDirectory] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef<string>("");

  useEffect(() => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (event: MessageEvent<AnalyzeResponse>) => {
      const msg = event.data;
      if (msg.requestId !== requestIdRef.current) return; // stale response from a superseded run
      if (msg.ok) {
        setResult(msg.result);
        setToday(msg.today);
        setStatus("done");
      } else {
        setError(msg.error);
        setStatus("error");
      }
    });
    workerRef.current = worker;
    setCanPickDirectory(supportsDirectoryPicker());
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const runAnalysis = useCallback((files: PickedFile[]) => {
    const worker = workerRef.current;
    if (worker === null || files.length === 0) return;
    const requestId = crypto.randomUUID();
    requestIdRef.current = requestId;
    setStatus("analyzing");
    setError(null);
    const req: AnalyzeRequest = { kind: "analyze", requestId, files };
    worker.postMessage(req);
  }, []);

  const analyzePaste = useCallback(() => {
    if (pasteText.trim().length === 0) return;
    const name = pasteName.trim().length > 0 ? pasteName.trim() : DEFAULT_PASTE_NAME;
    runAnalysis([{ path: name, text: pasteText }]);
  }, [pasteText, pasteName, runAnalysis]);

  const applyOutcome = useCallback(
    (outcome: ReadOutcome) => {
      setPickedFiles(outcome.files);
      setSkipped(outcome.skipped);
      if (outcome.files.length > 0) runAnalysis(outcome.files);
    },
    [runAnalysis]
  );

  const onFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const list = e.target.files;
      if (list === null || list.length === 0) return;
      setStatus("reading");
      void readFileList(list).then(applyOutcome);
      e.target.value = ""; // allow re-picking the same file/folder
    },
    [applyOutcome]
  );

  const onPickDirectory = useCallback(() => {
    setStatus("reading");
    void pickDirectory()
      .then(applyOutcome)
      .catch(() => {
        setStatus("idle"); // user cancelled the native picker — not an error
      });
  }, [applyOutcome]);

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragOver(false);
      setStatus("reading");
      void readDataTransfer(e.dataTransfer).then(applyOutcome);
    },
    [applyOutcome]
  );

  return (
    <div className="grid gap-10">
      <div className="border border-rule rounded-[var(--radius-brand)] bg-white/50 p-6">
        <h2 className="font-house-mono text-sm font-semibold">Paste</h2>
        <div className="mt-3 flex items-center gap-2">
          <label htmlFor="paste-name" className="font-house-mono text-xs text-ink/60">
            treat as
          </label>
          <input
            id="paste-name"
            type="text"
            value={pasteName}
            onChange={(e) => {
              setPasteName(e.target.value);
            }}
            className="font-house-mono text-xs border border-rule rounded-[var(--radius-brand)] px-2 py-1 bg-paper"
          />
        </div>
        <textarea
          value={pasteText}
          onChange={(e) => {
            setPasteText(e.target.value);
          }}
          rows={10}
          placeholder="Paste your CLAUDE.md / AGENTS.md content here…"
          className="mt-3 w-full font-house-mono text-sm border border-rule rounded-[var(--radius-brand)] p-3 bg-paper"
        />
        <button
          type="button"
          onClick={analyzePaste}
          disabled={pasteText.trim().length === 0}
          className="mt-3 inline-flex items-center rounded-[var(--radius-brand)] bg-ink px-4 py-2 font-house-mono text-sm text-paper hover:bg-amber disabled:opacity-40"
        >
          Analyze paste
        </button>
      </div>

      <div
        className={`border-2 border-dashed rounded-[var(--radius-brand)] p-8 text-center ${dragOver ? "border-amber bg-amber-soft" : "border-rule bg-white/30"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => {
          setDragOver(false);
        }}
        onDrop={onDrop}
      >
        <h2 className="font-house-mono text-sm font-semibold">Drop files or a folder</h2>
        <p className="mt-2 text-sm text-ink/70">
          Uses the File System Access API when your browser supports it; falls back to a plain file picker
          otherwise. Nothing leaves this tab.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {canPickDirectory ? (
            <button
              type="button"
              onClick={onPickDirectory}
              className="rounded-[var(--radius-brand)] border border-ink px-4 py-2 font-house-mono text-sm hover:border-amber hover:text-amber"
            >
              Choose a folder
            </button>
          ) : (
            <label className="cursor-pointer rounded-[var(--radius-brand)] border border-ink px-4 py-2 font-house-mono text-sm hover:border-amber hover:text-amber">
              Choose a folder
              <input
                type="file"
                // @ts-expect-error -- webkitdirectory is a non-standard attribute TS's DOM lib does not model
                webkitdirectory=""
                multiple
                onChange={onFileInput}
                className="hidden"
              />
            </label>
          )}
          <label className="cursor-pointer rounded-[var(--radius-brand)] border border-rule px-4 py-2 font-house-mono text-sm hover:border-amber hover:text-amber">
            Choose files
            <input type="file" multiple onChange={onFileInput} className="hidden" />
          </label>
        </div>
        {pickedFiles.length > 0 && (
          <p className="mt-4 font-house-mono text-xs text-ink/60">
            {String(pickedFiles.length)} file(s) read
            {skipped.length > 0 ? `, ${String(skipped.length)} skipped (over 2 MB): ${skipped.join(", ")}` : ""}
          </p>
        )}
      </div>

      <div className="border border-rule rounded-[var(--radius-brand)] bg-white/40 p-4 text-sm leading-relaxed text-ink/80">
        <p className="font-house-mono text-xs uppercase tracking-widest text-ink/60">Nothing is uploaded</p>
        <p className="mt-2">
          Analysis runs entirely in a Web Worker inside this tab — there is no upload, no route handler,
          no server function on this site at all (SPEC §5/§11; verified by CI&rsquo;s zero-functions gate).
          Verify it yourself: open your browser&rsquo;s Network tab and run an analysis. The first run on a
          fresh page load fetches this site&rsquo;s own analysis code and the tokenizer&rsquo;s rank table —
          same-origin GET requests for static files, nothing else — and every run after that fetches
          nothing at all, because the code is already loaded. Watch for what never appears: a POST, a
          PUT, or any request to a host that isn&rsquo;t this one. The worker&rsquo;s source is one file —{" "}
          <a
            href="https://github.com/jamessuuu/chaff/blob/main/apps/web/src/app/analyze/worker.ts"
            className="underline decoration-rule hover:text-amber"
          >
            apps/web/src/app/analyze/worker.ts
          </a>
          .
        </p>
      </div>

      <div aria-live="polite">
        {status === "reading" && <p className="font-house-mono text-sm text-ink/60">Reading files…</p>}
        {status === "analyzing" && <p className="font-house-mono text-sm text-ink/60">Analyzing…</p>}
        {status === "error" && error !== null && (
          <p className="border border-amber/50 bg-amber-soft rounded-[var(--radius-brand)] p-4 text-sm text-ink">
            {error}
          </p>
        )}
        {status === "done" && result !== null && (
          <div>
            {today !== null && (
              <p className="font-house-mono text-xs text-ink/50">
                --today {today} (system date; date-relative rules use it, pass a different name/date by
                re-pasting)
              </p>
            )}
            <div className="mt-4">
              <ResultSummary result={result} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
