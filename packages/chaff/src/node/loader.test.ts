import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { ChaffError } from "../core/errors.js";
import { loadFileSet, loadSets } from "./loader.js";

const roots: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "chaff-loader-"));
  roots.push(root);
  return root;
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

describe("loadFileSet", () => {
  it("normalizes CRLF + BOM before any span exists", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "﻿# hi\r\nline two\r\n", "utf8");
    const set = await loadFileSet(join(root, "CLAUDE.md"));
    expect(set.entries[0]?.text).toBe("# hi\nline two\n");
    expect(set.entries[0]?.bytes).toBe(14);
  });

  it("infers kind by basename (full inference lands at M2)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "MEMORY.md"), "# index\n", "utf8");
    const set = await loadFileSet(join(root, "MEMORY.md"));
    expect(set.entries[0]?.kind).toBe("memory-index");
    expect(set.entries[0]?.load).toBe("resident");
  });

  it("pre-checks import target existence, with root-relative POSIX display paths", async () => {
    const root = await makeRoot();
    await mkdir(join(root, "docs"));
    await writeFile(join(root, "docs", "present.md"), "here\n", "utf8");
    await writeFile(
      join(root, "CLAUDE.md"),
      "ok: @docs/present.md\nbroken: @docs/absent.md\n",
      "utf8"
    );
    const set = await loadFileSet(join(root, "CLAUDE.md"));
    const imports = set.entries[0]?.imports ?? [];
    expect(imports.map((i) => [i.resolved, i.exists])).toEqual([
      ["docs/present.md", true],
      ["docs/absent.md", false],
    ]);
  });

  it("keeps an external (outside-root) import displayed as written — never a machine path", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @../outside.md\n", "utf8");
    const set = await loadFileSet(join(root, "CLAUDE.md"));
    expect(set.entries[0]?.imports?.[0]?.resolved).toBe("../outside.md");
  });

  it("throws ENTRY_UNREADABLE for a missing file (SPEC §9: exit 2, no partial score)", async () => {
    const root = await makeRoot();
    await expect(loadFileSet(join(root, "nope.md"))).rejects.toThrow(ChaffError);
    await expect(loadFileSet(join(root, "nope.md"))).rejects.toMatchObject({
      code: "ENTRY_UNREADABLE",
    });
  });

  it("throws ENTRY_UNREADABLE for a directory", async () => {
    const root = await makeRoot();
    await expect(loadFileSet(root)).rejects.toMatchObject({ code: "ENTRY_UNREADABLE" });
  });
});

describe("loadSets — config-driven sets (M2)", () => {
  const CONFIG = `{
    "sets": {
      "session": { "entries": [{ "path": "CLAUDE.md" }, { "path": ".claude/rules/*.md" }] },
      "tools": { "entries": [{ "path": "tools.json", "kind": "tool-defs" }] }
    }
  }`;

  async function makeConfigRoot(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "chaff-sets-"));
    roots.push(root);
    await writeFile(join(root, "chaff.config.json"), CONFIG);
    await writeFile(join(root, "CLAUDE.md"), "# root\n");
    await writeFile(join(root, "tools.json"), "[]\n");
    return root;
  }

  it("loads every set by default, in config order", async () => {
    const root = await makeConfigRoot();
    const { sets, config } = await loadSets({ cwd: root, onWarn: () => undefined });
    expect(sets.map((s) => s.id)).toEqual(["session", "tools"]);
    expect(config?.failOn).toBe("enforced");
  });

  it("--set selects one set; an unknown id is CONFIG_INVALID", async () => {
    const root = await makeConfigRoot();
    const { sets } = await loadSets({ cwd: root, set: "tools", onWarn: () => undefined });
    expect(sets.map((s) => s.id)).toEqual(["tools"]);
    await expect(loadSets({ cwd: root, set: "nope", onWarn: () => undefined })).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
  });

  it("a glob matching nothing is a WARNING with the pattern echoed, not an error (SPEC §9)", async () => {
    const root = await makeConfigRoot();
    const warnings: string[] = [];
    const { sets } = await loadSets({ cwd: root, set: "session", onWarn: (m) => warnings.push(m) });
    expect(warnings).toEqual(["glob matched no files: .claude/rules/*.md"]);
    expect(sets[0]?.entries.map((e) => e.path)).toEqual(["CLAUDE.md"]);
  });

  it("no config and no paths is CONFIG_INVALID with a hint", async () => {
    const root = await mkdtemp(join(tmpdir(), "chaff-empty-"));
    roots.push(root);
    await expect(loadSets({ cwd: root })).rejects.toMatchObject({ code: "CONFIG_INVALID" });
  });

  it("declared entries are deduped and sorted (entry-order shuffle ⇒ same set)", async () => {
    const root = await mkdtemp(join(tmpdir(), "chaff-order-"));
    roots.push(root);
    await writeFile(join(root, "a.md"), "a\n");
    await writeFile(join(root, "b.md"), "b\n");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "entries": [{ "path": "b.md" }, { "path": "a.md" }, { "path": "b.md" }] } } }`
    );
    const { sets } = await loadSets({ cwd: root });
    expect(sets[0]?.entries.map((e) => e.path)).toEqual(["a.md", "b.md"]);
  });

  it("memory topics: markdown siblings of a declared MEMORY.md are on-demand memory-topic", async () => {
    const root = await mkdtemp(join(tmpdir(), "chaff-memory-"));
    roots.push(root);
    await mkdir(join(root, "memory"));
    await writeFile(join(root, "memory", "MEMORY.md"), "# index\n");
    await writeFile(join(root, "memory", "worlds.md"), "# topic\n");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "entries": [{ "path": "memory/MEMORY.md" }, { "path": "memory/worlds.md" }] } } }`
    );
    const { sets } = await loadSets({ cwd: root });
    const byPath = new Map(sets[0]?.entries.map((e) => [e.path, e]));
    expect(byPath.get("memory/MEMORY.md")?.kind).toBe("memory-index");
    expect(byPath.get("memory/MEMORY.md")?.load).toBe("resident");
    expect(byPath.get("memory/worlds.md")?.kind).toBe("memory-topic");
    expect(byPath.get("memory/worlds.md")?.load).toBe("on-demand");
  });

  it("generic harness: undeclared load is on-demand WITH a note (Decision 1)", async () => {
    const root = await mkdtemp(join(tmpdir(), "chaff-generic-"));
    roots.push(root);
    await writeFile(join(root, "prompt.md"), "system prompt\n");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "harness": "generic", "sets": { "s": { "entries": [{ "path": "prompt.md" }] } } }`
    );
    const notes: string[] = [];
    const { sets } = await loadSets({ cwd: root, onNote: (m) => notes.push(m) });
    expect(sets[0]?.entries[0]?.load).toBe("on-demand");
    expect(notes.join("\n")).toContain("generic harness");
  });

  it("SET_TOO_LARGE: a set over 5 MB is a hard stop (SPEC §9)", async () => {
    const root = await mkdtemp(join(tmpdir(), "chaff-big-"));
    roots.push(root);
    await writeFile(join(root, "big.md"), `${"x".repeat(5 * 1024 * 1024 + 16)}\n`);
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "entries": [{ "path": "big.md" }] } } }`
    );
    await expect(loadSets({ cwd: root })).rejects.toMatchObject({ code: "SET_TOO_LARGE" });
  });
});
