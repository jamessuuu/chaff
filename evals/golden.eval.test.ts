/**
 * Golden eval cases (SPEC §11, M1 slice of the ≥40-case bar): each case is
 * an input set plus expected.json holding the EXACT set of finding ids,
 * tiers, and spans. Scoring is set equality, so a false positive fails the
 * case as hard as a miss. Cases run through the real CLI wiring (loader →
 * analyze → json reporter → exit gate) with --today pinned.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { parseResult, runCli, SpanSchema } from "chaff";

/** Zod boundary for the committed expectation files themselves (SPEC §12.1). */
const ExpectedSchema = z.strictObject({
  input: z.string().min(1),
  exitCode: z.number().int().nonnegative(),
  findings: z.array(
    z.strictObject({
      ruleId: z.string().min(1),
      tier: z.enum(["enforced", "heuristic"]),
      evidence: z.enum(["measured", "structural", "unmeasured"]),
      file: z.string().min(1),
      span: SpanSchema,
    })
  ),
  profile: z.strictObject({
    residentTokens: z.number().int().nonnegative(),
    droppedTokens: z.number().int().nonnegative(),
  }),
});

const casesDir = fileURLToPath(new URL("./cases", import.meta.url));
const caseNames = readdirSync(casesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

describe("golden cases (set equality — a false positive fails the case)", () => {
  it("has the three M1 cases", () => {
    expect(caseNames).toEqual(["broken-import", "clean", "memory-over-limit"]);
  });

  for (const name of caseNames) {
    it(`golden: ${name}`, async () => {
      const dir = join(casesDir, name);
      const expected = ExpectedSchema.parse(
        JSON.parse(readFileSync(join(dir, "expected.json"), "utf8"))
      );

      let stdout = "";
      let stderr = "";
      const exitCode = await runCli(
        [
          "analyze",
          expected.input,
          "--json",
          "--today",
          "2026-08-08",
        ],
        {
          stdout: (chunk) => {
            stdout += chunk;
          },
          stderr: (chunk) => {
            stderr += chunk;
          },
          cwd: dir,
        }
      );
      expect(stderr).toBe("");
      expect(exitCode).toBe(expected.exitCode);

      const result = parseResult(JSON.parse(stdout));
      const actual = result.sets.flatMap((s) =>
        s.findings.map((f) => ({
          ruleId: f.ruleId,
          tier: f.tier,
          evidence: f.evidence,
          file: f.file,
          span: f.span,
        }))
      );

      // Set equality over (ruleId, tier, evidence, file, span) tuples.
      const key = (x: unknown): string => JSON.stringify(x);
      expect(new Set(actual.map(key))).toEqual(new Set(expected.findings.map(key)));
      expect(actual).toHaveLength(expected.findings.length);

      // Dropped tokens accounted exactly (SPEC §2 Decision 2).
      const set = result.sets[0];
      expect(set?.profile.resident.tokens).toBe(expected.profile.residentTokens);
      expect(set?.profile.dropped.tokens).toBe(expected.profile.droppedTokens);
    });
  }
});
