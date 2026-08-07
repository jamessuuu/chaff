import { describe, expect, it } from "vitest";

import { parseInstructionsLog } from "./hook-log.js";

const EVENT = {
  hook_event_name: "InstructionsLoaded",
  session_id: "abc",
  instructions: [
    { path: "CLAUDE.md", reason: "project memory" },
    { path: "docs/x.md", loaded: false },
  ],
};

describe("parseInstructionsLog (Decision 4: pinned shape, degrade on mismatch)", () => {
  it("accepts a single pinned-shape event", () => {
    const parsed = parseInstructionsLog(JSON.stringify(EVENT));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.instructions.map((i) => i.path)).toEqual(["CLAUDE.md", "docs/x.md"]);
  });

  it("tolerates unknown extra keys (logs evolve; the pin is the load-bearing fields)", () => {
    const parsed = parseInstructionsLog(
      JSON.stringify({ ...EVENT, transcript_path: "/tmp/t", instructions: [{ path: "a.md", ts: 1 }] })
    );
    expect(parsed.ok).toBe(true);
  });

  it("accepts JSONL and ignores unrelated events", () => {
    const jsonl = [
      JSON.stringify({ hook_event_name: "SessionStart" }),
      JSON.stringify(EVENT),
      JSON.stringify({ hook_event_name: "Stop" }),
    ].join("\n");
    const parsed = parseInstructionsLog(jsonl);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.instructions).toHaveLength(2);
  });

  it("mismatch: wrong event name → ok:false with a reason (never a wrong number)", () => {
    const parsed = parseInstructionsLog(JSON.stringify({ hook_event_name: "Other", files: [] }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason.length).toBeGreaterThan(0);
  });

  it("mismatch: instructions items missing path", () => {
    const parsed = parseInstructionsLog(
      JSON.stringify({ hook_event_name: "InstructionsLoaded", instructions: [{ file: "a.md" }] })
    );
    expect(parsed.ok).toBe(false);
  });

  it("mismatch: not JSON at all", () => {
    expect(parseInstructionsLog("plain text log").ok).toBe(false);
    expect(parseInstructionsLog("").ok).toBe(false);
  });
});
