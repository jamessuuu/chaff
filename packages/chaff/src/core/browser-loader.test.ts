import { describe, expect, it } from "vitest";

import { analyze } from "./analyze.js";
import { buildBrowserContextSet } from "./browser-loader.js";
import { ChaffError } from "./errors.js";
import { MAX_BROWSER_FILE_BYTES } from "./limits.js";

describe("buildBrowserContextSet", () => {
  it("materializes a single pasted file as a resident claude-md entry (paste mode)", () => {
    const set = buildBrowserContextSet([{ path: "CLAUDE.md", text: "# Root\n\nBe terse.\n" }]);
    expect(set.harness).toBe("claude-code");
    expect(set.entries).toHaveLength(1);
    expect(set.entries[0]).toMatchObject({ path: "CLAUDE.md", kind: "claude-md", load: "resident" });
  });

  it("resolves an in-set @import as a resident, inlined entry", () => {
    const set = buildBrowserContextSet([
      { path: "CLAUDE.md", text: "See @docs/style.md for rules.\n" },
      { path: "docs/style.md", text: "Use tabs.\n" },
    ]);
    const style = set.entries.find((e) => e.path === "docs/style.md");
    expect(style).toMatchObject({ load: "resident", origin: "import", importedBy: "CLAUDE.md" });
    const result = analyze(set, { today: "2026-08-08" });
    expect(result.sets[0]?.findings).toEqual([]);
  });

  it("flags a broken import when the target was not dropped", () => {
    const set = buildBrowserContextSet([{ path: "CLAUDE.md", text: "See @docs/missing.md.\n" }]);
    const result = analyze(set, { today: "2026-08-08" });
    const findings = result.sets[0]?.findings ?? [];
    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe("import.broken-target");
  });

  it("breaks an import cycle at first repeat", () => {
    const set = buildBrowserContextSet([
      { path: "CLAUDE.md", text: "@a.md" },
      { path: "a.md", text: "@CLAUDE.md" },
    ]);
    const result = analyze(set, { today: "2026-08-08" });
    const ids = (result.sets[0]?.findings ?? []).map((f) => f.ruleId);
    expect(ids).toContain("import.cycle");
  });

  it("marks a home-relative (~) import external and unresolved — no filesystem to read", () => {
    const set = buildBrowserContextSet([{ path: "CLAUDE.md", text: "@~/.claude/CLAUDE.md" }]);
    const ref = set.entries[0]?.imports?.[0];
    expect(ref).toMatchObject({ exists: false, external: true });
  });

  it("respects a rule-md `paths:` frontmatter as on-demand, like the CLI", () => {
    const set = buildBrowserContextSet([
      { path: "CLAUDE.md", text: "# Root\n" },
      {
        path: ".claude/rules/frontend.md",
        text: '---\npaths:\n  - "src/**"\n---\n\nUse tabs there.\n',
      },
    ]);
    const rule = set.entries.find((e) => e.path === ".claude/rules/frontend.md");
    expect(rule).toMatchObject({ kind: "rule-md", load: "on-demand" });
  });

  it("declared kind/load hints override auto-classification, mirroring EntryDecl", () => {
    const set = buildBrowserContextSet([
      { path: "prompt.md", text: "You are terse.\n", kind: "system-prompt", load: "resident" },
      { path: "extra.md", text: "Extra detail.\n", load: "on-demand" },
    ]);
    expect(set.entries.find((e) => e.path === "prompt.md")).toMatchObject({
      kind: "system-prompt",
      load: "resident",
    });
    expect(set.entries.find((e) => e.path === "extra.md")).toMatchObject({ load: "on-demand" });
  });

  it("generic harness: undeclared load is on-demand with a printed note (Decision 1)", () => {
    const notes: string[] = [];
    const set = buildBrowserContextSet([{ path: "CLAUDE.md", text: "# Root\n" }], {
      harness: "generic",
      onNote: (m) => notes.push(m),
    });
    expect(set.entries[0]?.load).toBe("on-demand");
    expect(notes).toHaveLength(1);
  });

  it("is deterministic regardless of input file order", () => {
    const a = buildBrowserContextSet([
      { path: "CLAUDE.md", text: "See @b.md.\n" },
      { path: "b.md", text: "Detail.\n" },
    ]);
    const b = buildBrowserContextSet([
      { path: "b.md", text: "Detail.\n" },
      { path: "CLAUDE.md", text: "See @b.md.\n" },
    ]);
    expect(a.entries.map((e) => e.path)).toEqual(b.entries.map((e) => e.path));
  });

  it("rejects a single file over the 2 MB browser cap by name", () => {
    const huge = "a".repeat(MAX_BROWSER_FILE_BYTES + 1);
    expect(() => buildBrowserContextSet([{ path: "CLAUDE.md", text: huge }])).toThrow(ChaffError);
    try {
      buildBrowserContextSet([{ path: "CLAUDE.md", text: huge }]);
    } catch (err) {
      expect(err).toBeInstanceOf(ChaffError);
      expect((err as ChaffError).code).toBe("SET_TOO_LARGE");
      expect((err as ChaffError).message).toContain("CLAUDE.md");
    }
  });

  it("dedupes files sharing a normalized path, first wins", () => {
    const set = buildBrowserContextSet([
      { path: "/CLAUDE.md", text: "first\n" },
      { path: "CLAUDE.md", text: "second\n" },
    ]);
    expect(set.entries).toHaveLength(1);
    expect(set.entries[0]?.text).toBe("first\n");
  });
});
