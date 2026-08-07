import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { analyzeSets } from "../core/analyze.js";
import { applyFixes } from "./fixer.js";
import { loadSets } from "./loader.js";

const roots: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "chaff-fix-"));
  roots.push(root);
  return root;
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

describe("--fix applier (SPEC §5: mechanical, span-local, never prose)", () => {
  it("removes a dead import line entirely when the import is alone on it", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "# T\n\n@docs/gone.md\n\nkeep this\n", "utf8");
    const { sets } = await loadSets({ cwd: root, paths: ["CLAUDE.md"] });
    const result = analyzeSets(sets, { today: "2026-08-08" });
    const outcome = await applyFixes(sets, result);
    expect(outcome.applied.map((a) => a.ruleId)).toEqual(["import.broken-target"]);
    expect(await readFile(join(root, "CLAUDE.md"), "utf8")).toBe("# T\n\n\nkeep this\n");
  });

  it("removes only the token when the line carries other prose", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/gone.md for detail\n", "utf8");
    const { sets } = await loadSets({ cwd: root, paths: ["CLAUDE.md"] });
    const result = analyzeSets(sets, { today: "2026-08-08" });
    await applyFixes(sets, result);
    expect(await readFile(join(root, "CLAUDE.md"), "utf8")).toBe("see  for detail\n");
  });

  it("preserves BOM and CRLF endings outside the fixed span", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "﻿# T\r\n\r\n@docs/gone.md\r\n\r\nkeep\r\n", "utf8");
    const { sets } = await loadSets({ cwd: root, paths: ["CLAUDE.md"] });
    const result = analyzeSets(sets, { today: "2026-08-08" });
    const outcome = await applyFixes(sets, result);
    expect(outcome.applied).toHaveLength(1);
    expect(await readFile(join(root, "CLAUDE.md"), "utf8")).toBe("﻿# T\r\n\r\n\r\nkeep\r\n");
  });

  it("cycle imports carry a mechanical fix; depth-exceeded does not", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "a.md"), "start @b.md\n", "utf8");
    await writeFile(join(root, "b.md"), "back @a.md\n", "utf8");
    const { sets } = await loadSets({ cwd: root, paths: ["a.md"] });
    const result = analyzeSets(sets, { today: "2026-08-08" });
    const cycle = result.sets[0]?.findings.find((f) => f.ruleId === "import.cycle");
    expect(cycle?.fix?.mechanical).toBe(true);

    const chain = await makeRoot();
    for (const [i, next] of ["1", "2", "3", "4", "5", "6"].entries()) {
      await writeFile(join(chain, `h${String(i)}.md`), `go @h${next}.md\n`, "utf8");
    }
    await writeFile(join(chain, "h6.md"), "end\n", "utf8");
    const deep = await loadSets({ cwd: chain, paths: ["h0.md"] });
    const deepResult = analyzeSets(deep.sets, { today: "2026-08-08" });
    const depth = deepResult.sets[0]?.findings.find((f) => f.ruleId === "import.depth-exceeded");
    expect(depth).toBeDefined();
    expect(depth?.fix).toBeUndefined();
  });
});
