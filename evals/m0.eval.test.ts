/**
 * Eval stage wiring (M0). The golden set (SPEC §11: exact-match cases,
 * false-positive suite, determinism, tokenizer honesty, evidence
 * verification) grows from M1 onward. This file exists so the five-stage
 * CI pipeline (PROGRAM.md D6) is wired from the first commit, and so an
 * eval-stage failure later is a signal, not plumbing.
 *
 * The one real assertion it carries: the pipeline shape itself. The five
 * stages must exist, by name, in the committed order.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

describe("five-stage CI pipeline (M0)", () => {
  it("declares typecheck → lint → unit → e2e:smoke → eval, in order", () => {
    const ciPath = fileURLToPath(new URL("../.github/workflows/ci.yml", import.meta.url));
    const ci = readFileSync(ciPath, "utf8");
    const stages = ["name: typecheck", "name: lint", "name: unit", "name: e2e-smoke", "name: eval"];
    const positions = stages.map((s) => ci.indexOf(s));
    for (const [i, pos] of positions.entries()) {
      expect(pos, `stage missing from ci.yml: ${stages[i] ?? ""}`).toBeGreaterThan(-1);
    }
    const sorted = [...positions].sort((a, b) => a - b);
    expect(positions, "stages out of order in ci.yml").toEqual(sorted);
  });
});
