import { describe, expect, it } from "vitest";

import { classifyEntry, inferKind } from "./classify.js";

describe("inferKind (path shapes)", () => {
  it("maps the documented shapes", () => {
    expect(inferKind("CLAUDE.md")).toBe("claude-md");
    expect(inferKind("CLAUDE.local.md")).toBe("claude-md");
    expect(inferKind("packages/web/CLAUDE.md")).toBe("claude-md");
    expect(inferKind("AGENTS.md")).toBe("agents-md");
    expect(inferKind("MEMORY.md")).toBe("memory-index");
    expect(inferKind(".claude/rules/style.md")).toBe("rule-md");
    expect(inferKind(".claude/skills/deploy/SKILL.md")).toBe("skill");
    expect(inferKind(".claude/agents/reviewer.md")).toBe("subagent");
    expect(inferKind(".mcp.json")).toBe("tool-defs");
    expect(inferKind("tools/list.json")).toBe("tool-defs");
    expect(inferKind("memory/topic.md", true)).toBe("memory-topic");
    expect(inferKind("docs/api.md")).toBe("claude-md"); // declared md = instruction file
  });
});

describe("classifyEntry — claude-code load table (SPEC §2 Decision 1, cited)", () => {
  const cc = (path: string, extra: Record<string, unknown> = {}) =>
    classifyEntry("claude-code", { path, ...extra });

  it("root + ancestor CLAUDE.md/CLAUDE.local.md are resident", () => {
    expect(cc("CLAUDE.md").load).toBe("resident");
    expect(cc("CLAUDE.local.md").load).toBe("resident");
    expect(cc("../CLAUDE.md").load).toBe("resident");
    expect(cc("../../AGENTS.md").load).toBe("resident");
    expect(cc("~/.claude/CLAUDE.md").load).toBe("resident");
    expect(cc(".claude/CLAUDE.md").load).toBe("resident");
  });

  it("subdirectory CLAUDE.md loads on demand", () => {
    expect(cc("packages/web/CLAUDE.md").load).toBe("on-demand");
  });

  it("rule-md: paths-scoped → on-demand, otherwise resident", () => {
    expect(cc(".claude/rules/a.md", { hasPathsFrontmatter: false }).load).toBe("resident");
    expect(cc(".claude/rules/a.md", { hasPathsFrontmatter: true }).load).toBe("on-demand");
  });

  it("skill and subagent bodies are on-demand", () => {
    expect(cc(".claude/skills/x/SKILL.md").load).toBe("on-demand");
    expect(cc(".claude/agents/x.md").load).toBe("on-demand");
  });

  it("memory index resident (up to the cut), topics on-demand", () => {
    expect(cc("MEMORY.md").load).toBe("resident");
    expect(cc("memory/topic.md", { inMemoryDir: true }).load).toBe("on-demand");
  });

  it("tool-defs are resident", () => {
    expect(cc(".mcp.json").load).toBe("resident");
  });

  it("an explicit declared load always wins", () => {
    expect(cc("CLAUDE.md", { declaredLoad: "on-demand" }).load).toBe("on-demand");
    expect(cc(".claude/skills/x/SKILL.md", { declaredLoad: "resident" }).load).toBe("resident");
  });
});

describe("classifyEntry — generic harness (declaration-only, Decision 1)", () => {
  it("undeclared load → on-demand WITH a printed note (guessing is not permitted)", () => {
    const c = classifyEntry("generic", { path: "CLAUDE.md" });
    expect(c.load).toBe("on-demand");
    expect(c.note).toContain("generic harness");
    expect(c.note).toContain("CLAUDE.md");
  });

  it("declared load → no note", () => {
    const c = classifyEntry("generic", { path: "prompt.md", declaredLoad: "resident" });
    expect(c.load).toBe("resident");
    expect(c.note).toBeNull();
  });
});
