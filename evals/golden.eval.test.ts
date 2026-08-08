/**
 * Golden eval cases (SPEC §11, M3 bar): each case is an input set plus
 * expected.json holding the EXACT set of finding ids, tiers, spans, AND the
 * resulting chaffTokens/chaffPct. Scoring is set equality on findings, so a
 * false positive fails the case as hard as a miss — and the score assertion
 * catches the sibling failure mode: a finding whose (ruleId, tier, evidence,
 * file, span) tuple is correct but whose contribution to chaff% is not (a
 * rule that claims a span larger than the text it identifies, SPEC §7
 * Decision 6). Cases run through the real CLI wiring (loader → analyze →
 * json reporter → exit gate) with --today pinned.
 *
 * The M3 green gate (SPEC §13): ≥40 cases at 100% exact match, covering
 * every implemented rule positively and at least one near-miss negative
 * per rule (the *-neg cases).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { parseResult, rules, runCli, SpanSchema } from "chaff";

/** Zod boundary for the committed expectation files themselves (SPEC §12.1). */
const ExpectedSchema = z.strictObject({
  /** Path-mode input; absent = config discovery in the case dir. */
  input: z.string().min(1).optional(),
  /** Subdirectory the CLI runs in (external-import cases keep files above the root). */
  cwd: z.string().min(1).optional(),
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
  /**
   * Critical-1 regression gate: chaffTokens/chaffPct summed across sets
   * (chaffPct re-derived from the summed values with chaff's own rounding
   * rule, matching how profile.* is already aggregated above) — pinned so a
   * rule that inflates the numerator (e.g. a set-level aggregate finding
   * claiming a span larger than the text it identifies, SPEC §7 Decision 6)
   * fails a case even when ruleId/tier/evidence/file/span all still match.
   */
  score: z.strictObject({
    chaffTokens: z.number().int().nonnegative(),
    chaffPct: z.number().nonnegative(),
  }),
});

const casesDir = fileURLToPath(new URL("./cases", import.meta.url));
const caseNames = readdirSync(casesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

describe("golden cases (set equality — a false positive fails the case)", () => {
  it("meets the M3 bar: at least 40 cases", () => {
    expect(caseNames.length).toBeGreaterThanOrEqual(40);
  });

  it("covers every implemented rule positively; placeholder rules never fire", () => {
    const flagged = new Set<string>();
    for (const name of caseNames) {
      const expected = ExpectedSchema.parse(
        JSON.parse(readFileSync(join(casesDir, name, "expected.json"), "utf8"))
      );
      for (const f of expected.findings) flagged.add(f.ruleId);
    }
    const implemented = rules.filter((r) => r.plannedMeasured !== true);
    for (const rule of implemented) {
      expect(flagged, `no golden case flags ${rule.id}`).toContain(rule.id);
    }
    // Planned measured rules have no detector yet — a finding from one here
    // would mean the catalog is claiming more than the evidence supports.
    for (const rule of rules.filter((r) => r.plannedMeasured === true)) {
      expect(flagged, `placeholder rule ${rule.id} produced a finding`).not.toContain(rule.id);
    }
    const negatives = caseNames.filter((n) => n.endsWith("-neg") || n === "clean");
    expect(negatives.length).toBeGreaterThanOrEqual(implemented.length);
  });

  for (const name of caseNames) {
    it(`golden: ${name}`, async () => {
      const dir = join(casesDir, name);
      const expected = ExpectedSchema.parse(
        JSON.parse(readFileSync(join(dir, "expected.json"), "utf8"))
      );

      let stdout = "";
      let stderr = "";
      const argv = ["analyze", "--json", "--today", "2026-08-08"];
      if (expected.input !== undefined) argv.splice(1, 0, expected.input);
      const exitCode = await runCli(argv, {
        stdout: (chunk) => {
          stdout += chunk;
        },
        stderr: (chunk) => {
          stderr += chunk;
        },
        cwd: expected.cwd !== undefined ? join(dir, expected.cwd) : dir,
      });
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

      // Accounting pinned as a regression value (hand-computation is the
      // M2 profile eval's job; goldens keep it from drifting silently).
      const resident = result.sets.reduce((sum, s) => sum + s.profile.resident.tokens, 0);
      const dropped = result.sets.reduce((sum, s) => sum + s.profile.dropped.tokens, 0);
      expect(resident).toBe(expected.profile.residentTokens);
      expect(dropped).toBe(expected.profile.droppedTokens);

      // Critical-1 regression gate: the finding-tuple equality above says
      // nothing about SCORE — a rule can match ruleId/tier/evidence/file/
      // span exactly while still claiming a wildly wrong slice of the file
      // as chaff (e.g. an aggregate finding anchored on the whole file, SPEC
      // §7 Decision 6). Pin chaffTokens/chaffPct too, so that regresses.
      const chaffTokens = result.sets.reduce((sum, s) => sum + s.score.chaffTokens, 0);
      const chaffPct = resident === 0 ? 0 : Math.round((chaffTokens / resident) * 1000) / 10;
      expect(chaffTokens).toBe(expected.score.chaffTokens);
      expect(chaffPct).toBe(expected.score.chaffPct);
    });
  }
});
