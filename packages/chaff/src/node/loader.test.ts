import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { ChaffError } from "../core/errors.js";
import { loadFileSet } from "./loader.js";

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
