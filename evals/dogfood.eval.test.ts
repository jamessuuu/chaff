/**
 * Dogfood gate (SPEC §11): `chaff analyze` on the repo's OWN context set —
 * the root `chaff.config.json` + `CLAUDE.md` that describe how to work in
 * this repo — must exit 0 under the default `--fail-on enforced`. This is
 * the most credible claim the tool can make: the bar it enforces on every
 * user's context files, it also holds itself to.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { parseResult, runCli } from "chaff";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

describe("dogfood gate (SPEC §11: chaff analyze on chaff's own context set)", () => {
  it("exits 0 with zero enforced findings on the repo's own CLAUDE.md", async () => {
    let stdout = "";
    let stderr = "";
    const exitCode = await runCli(["analyze", "--json", "--today", "2026-08-08"], {
      stdout: (chunk) => {
        stdout += chunk;
      },
      stderr: (chunk) => {
        stderr += chunk;
      },
      cwd: repoRoot,
    });
    expect(stderr).toBe("");

    const result = parseResult(JSON.parse(stdout));
    const enforced = result.sets.flatMap((s) => s.findings).filter((f) => f.tier === "enforced");
    expect(enforced, JSON.stringify(enforced, null, 2)).toHaveLength(0);
    expect(exitCode).toBe(0);
  });
});
