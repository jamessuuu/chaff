import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { expandGlob, isGlobPattern } from "./glob.js";

const roots: string[] = [];

async function makeTree(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "chaff-glob-"));
  roots.push(root);
  await mkdir(join(root, ".claude", "rules", "deep"), { recursive: true });
  await mkdir(join(root, ".claude", "skills", "deploy"), { recursive: true });
  await mkdir(join(root, "node_modules", "pkg"), { recursive: true });
  await writeFile(join(root, ".claude", "rules", "a.md"), "a\n");
  await writeFile(join(root, ".claude", "rules", "b.md"), "b\n");
  await writeFile(join(root, ".claude", "rules", "deep", "c.md"), "c\n");
  await writeFile(join(root, ".claude", "rules", "notes.txt"), "t\n");
  await writeFile(join(root, ".claude", "skills", "deploy", "SKILL.md"), "s\n");
  await writeFile(join(root, "node_modules", "pkg", "x.md"), "x\n");
  return root;
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

describe("glob (deterministic, no deps)", () => {
  it("detects glob patterns", () => {
    expect(isGlobPattern(".claude/rules/*.md")).toBe(true);
    expect(isGlobPattern("docs/api.md")).toBe(false);
  });

  it("* stays within one segment; results are sorted POSIX paths", async () => {
    const root = await makeTree();
    expect(await expandGlob(root, ".claude/rules/*.md")).toEqual([
      ".claude/rules/a.md",
      ".claude/rules/b.md",
    ]);
  });

  it("** crosses segments", async () => {
    const root = await makeTree();
    expect(await expandGlob(root, ".claude/rules/**/*.md")).toEqual([
      ".claude/rules/a.md",
      ".claude/rules/b.md",
      ".claude/rules/deep/c.md",
    ]);
  });

  it("matches the skills shape", async () => {
    const root = await makeTree();
    expect(await expandGlob(root, ".claude/skills/*/SKILL.md")).toEqual([
      ".claude/skills/deploy/SKILL.md",
    ]);
  });

  it("never walks into node_modules or .git", async () => {
    const root = await makeTree();
    expect(await expandGlob(root, "**/*.md")).toEqual([
      ".claude/rules/a.md",
      ".claude/rules/b.md",
      ".claude/rules/deep/c.md",
      ".claude/skills/deploy/SKILL.md",
    ]);
  });

  it("returns [] for no matches (the loader turns this into a warning, not an error)", async () => {
    const root = await makeTree();
    expect(await expandGlob(root, "missing/*.md")).toEqual([]);
  });
});
