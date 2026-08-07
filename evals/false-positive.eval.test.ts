/**
 * False-positive suite (SPEC §11): ≥10 well-written, real-shaped sets — a
 * good AGENTS.md, a clean skill, a valid MCP tools list, a 40-line
 * CLAUDE.md, … — with ZERO enforced findings, hard-asserted. Heuristic
 * counts are snapshotted in heuristic-counts.json so any growth is visible
 * in the diff, never silent.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { parseResult, runCli } from "chaff";

const cleanDir = fileURLToPath(new URL("./clean", import.meta.url));
const setNames = readdirSync(cleanDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const SnapshotSchema = z.record(z.string(), z.record(z.string(), z.number().int().positive()));
const snapshot = SnapshotSchema.parse(
  JSON.parse(readFileSync(join(cleanDir, "heuristic-counts.json"), "utf8"))
);

describe("false-positive suite (SPEC §11: zero enforced findings on clean sets)", () => {
  it("has at least 10 clean real-shaped sets, and the snapshot covers exactly those sets", () => {
    expect(setNames.length).toBeGreaterThanOrEqual(10);
    expect(Object.keys(snapshot).sort()).toEqual(setNames);
  });

  for (const name of setNames) {
    it(`clean: ${name}`, async () => {
      let stdout = "";
      let stderr = "";
      const exitCode = await runCli(["analyze", "--json", "--today", "2026-08-08"], {
        stdout: (chunk) => {
          stdout += chunk;
        },
        stderr: (chunk) => {
          stderr += chunk;
        },
        cwd: join(cleanDir, name),
      });
      expect(stderr).toBe("");
      const result = parseResult(JSON.parse(stdout));
      const findings = result.sets.flatMap((s) => s.findings);

      // ZERO enforced findings — a false positive here fails the build.
      const enforced = findings.filter((f) => f.tier === "enforced");
      expect(enforced, JSON.stringify(enforced, null, 2)).toHaveLength(0);
      expect(exitCode).toBe(0);

      // Nothing silently skipped: a clean set is fully analyzed.
      expect(result.sets.flatMap((s) => s.notAnalyzed)).toHaveLength(0);

      // Heuristic counts pinned by snapshot — growth is visible in the diff.
      const counts: Record<string, number> = {};
      for (const f of findings.filter((x) => x.tier === "heuristic")) {
        counts[f.ruleId] = (counts[f.ruleId] ?? 0) + 1;
      }
      expect(counts).toEqual(snapshot[name] ?? {});
    });
  }
});
