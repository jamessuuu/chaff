/**
 * Import edge fixtures (M2 gate, SPEC §9 contracts): depth bound at four
 * hops, cycle broken at first repeat with each file counted once, external
 * imports resolved but counted separately, and nothing inside a code span
 * or fenced block is an import (pinned both ways).
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { parseResult, runCli, type SetResult } from "chaff";

const dir = fileURLToPath(new URL("./import-edges/set", import.meta.url));

async function analyzeSet(): Promise<{ code: number; set: SetResult }> {
  let stdout = "";
  const code = await runCli(["analyze", "--json", "--today", "2026-08-08"], {
    stdout: (c) => {
      stdout += c;
    },
    stderr: () => undefined,
    cwd: dir,
  });
  const result = parseResult(JSON.parse(stdout));
  const set = result.sets[0];
  if (!set) throw new Error("no set in result");
  return { code, set };
}

describe("import edges (SPEC §9)", () => {
  it("materializes the four-hop chain and stops at the documented limit", async () => {
    const { set } = await analyzeSet();
    const paths = set.profile.entries.map((e) => e.path);
    expect(paths).toContain("hop1.md");
    expect(paths).toContain("hop4.md");
    // hop5 would be the fifth hop — past "maximum depth of four hops",
    // so it never loads and is never materialized.
    expect(paths).not.toContain("hop5.md");
  });

  it("breaks the cycle at first repeat and counts each file once", async () => {
    const { set } = await analyzeSet();
    const cycleEntries = set.profile.entries.filter((e) => e.path.startsWith("cycle"));
    expect(cycleEntries.map((e) => e.path).sort()).toEqual(["cycle1.md", "cycle2.md"]);
  });

  it("resolves the external import but counts it separately (never resident)", async () => {
    const { set } = await analyzeSet();
    const external = set.profile.entries.filter((e) => e.external);
    expect(external.map((e) => e.path)).toEqual(["../outside.md"]);
    expect(set.profile.external.files).toBe(1);
    expect(set.profile.external.tokens).toBeGreaterThan(0);
    // External tokens are OUTSIDE the resident total (approval-gated).
    const residentSum = set.profile.entries
      .filter((e) => e.load === "resident" && !e.external)
      .reduce((sum, e) => sum + e.tokens, 0);
    expect(set.profile.resident.tokens).toBe(residentSum + set.profile.descriptions.tokens);
  });

  it("never treats code spans or fenced blocks as imports — no phantom entries, no phantom findings", async () => {
    const { set } = await analyzeSet();
    const paths = set.profile.entries.map((e) => e.path);
    expect(paths).not.toContain("fenced.md");
    expect(paths).not.toContain("span-only.md");
    const files = set.findings.map((f) => f.message);
    expect(files.join("\n")).not.toContain("fenced.md");
    expect(files.join("\n")).not.toContain("span-only.md");
  });

  it("flags only the genuinely missing target", async () => {
    const { code, set } = await analyzeSet();
    expect(code).toBe(1);
    const broken = set.findings.filter((f) => f.ruleId === "import.broken-target");
    expect(broken).toHaveLength(1);
    expect(broken[0]?.message).toContain("@missing.md");
  });

  it("imports inherit the importer's load class and record provenance", async () => {
    const { set } = await analyzeSet();
    const hop1 = set.profile.entries.find((e) => e.path === "hop1.md");
    expect(hop1?.load).toBe("resident");
    expect(hop1?.origin).toBe("import");
    expect(hop1?.importedBy).toBe("CLAUDE.md");
    const hop2 = set.profile.entries.find((e) => e.path === "hop2.md");
    expect(hop2?.importedBy).toBe("hop1.md");
  });
});
