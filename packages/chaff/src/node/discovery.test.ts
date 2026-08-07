import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { discoverEntries, findAncestorMemoryFiles } from "./discovery.js";

const roots: string[] = [];

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

describe("ancestor walk (SPEC §3: documented and bounded to the git root)", () => {
  it("collects ancestor CLAUDE.md files up to and including the git root", async () => {
    const base = await mkdtemp(join(tmpdir(), "chaff-anc-"));
    roots.push(base);
    // base/above/gitroot/mid/cwd — a CLAUDE.md above the git root must NOT be found.
    const gitroot = join(base, "above", "gitroot");
    const cwd = join(gitroot, "mid", "cwd");
    await mkdir(join(gitroot, ".git"), { recursive: true });
    await mkdir(cwd, { recursive: true });
    await writeFile(join(base, "above", "CLAUDE.md"), "too high\n");
    await writeFile(join(gitroot, "CLAUDE.md"), "git root memory\n");
    await writeFile(join(gitroot, "mid", "AGENTS.md"), "mid agents\n");

    const found = await findAncestorMemoryFiles(cwd);
    expect(found).toEqual(["../AGENTS.md", "../../CLAUDE.md"]);
  });

  it("discoverEntries includes ancestors only when cwd is not itself the git root", async () => {
    const base = await mkdtemp(join(tmpdir(), "chaff-anc2-"));
    roots.push(base);
    await mkdir(join(base, ".git"), { recursive: true });
    await writeFile(join(base, "CLAUDE.md"), "root\n");
    const { entries } = await discoverEntries(base);
    expect(entries.map((e) => e.path)).toEqual(["CLAUDE.md"]);
  });
});
