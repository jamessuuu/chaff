/**
 * Instructions-log fixtures (SPEC §3 Decision 4): the accepted log shape is
 * pinned by the committed fixture; a shape mismatch degrades to modeled
 * classification WITH a warning — never a wrong number.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { parseResult, runCli } from "chaff";

const dir = fileURLToPath(new URL("./hook-log", import.meta.url));

async function run(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";
  const code = await runCli(args, {
    stdout: (c) => {
      stdout += c;
    },
    stderr: (c) => {
      stderr += c;
    },
    cwd: dir,
  });
  return { code, stdout, stderr };
}

describe("--from-instructions-log (Decision 4)", () => {
  it("builds the set from the log: every loaded file resident, origin hook-log", async () => {
    const { code, stdout } = await run([
      "analyze",
      "--json",
      "--from-instructions-log",
      "instructions-log.json",
      "--today",
      "2026-08-08",
    ]);
    expect(code).toBe(0);
    const set = parseResult(JSON.parse(stdout)).sets[0];
    expect(set).toBeDefined();
    if (!set) return;
    // docs/extra.md would be modeled on-demand (subdirectory file) — the
    // log ground-truths it as resident.
    expect(set.profile.entries.map((e) => [e.path, e.load, e.origin])).toEqual([
      ["CLAUDE.md", "resident", "hook-log"],
      ["docs/extra.md", "resident", "hook-log"],
    ]);
    // loaded:false entries are excluded entirely.
    expect(set.profile.entries.map((e) => e.path)).not.toContain("not-loaded.md");
  });

  it("prints origin hook-log on every entry in the text profile", async () => {
    const { stdout } = await run([
      "profile",
      "--from-instructions-log",
      "instructions-log.json",
      "--today",
      "2026-08-08",
    ]);
    const entryLines = stdout.split("\n").filter((l) => l.startsWith("  "));
    expect(entryLines.length).toBeGreaterThan(0);
    for (const line of entryLines) {
      expect(line).toContain("origin hook-log");
    }
  });

  it("degrades to modeled classification WITH a warning on shape mismatch", async () => {
    const { code, stdout, stderr } = await run([
      "analyze",
      "--json",
      "--from-instructions-log",
      "malformed-log.json",
      "--today",
      "2026-08-08",
      "CLAUDE.md",
    ]);
    expect(stderr).toContain("chaff: warning — instructions log shape mismatch");
    expect(stderr).toContain("falling back to modeled classification");
    expect(code).toBe(0);
    const set = parseResult(JSON.parse(stdout)).sets[0];
    // Modeled, not ground-truthed: origin is config, not hook-log.
    expect(set?.profile.entries.map((e) => e.origin)).toEqual(["config"]);
  });
});
