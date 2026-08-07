import { describe, expect, it } from "vitest";

import { ChaffConfigSchema, defineConfig } from "./config.js";

const minimal = {
  sets: { session: { entries: [{ path: "CLAUDE.md" }] } },
};

describe("chaff.config schema (SPEC §3: Zod, unknown keys rejected)", () => {
  it("accepts the SPEC example shape", () => {
    const parsed = ChaffConfigSchema.parse({
      harness: "claude-code",
      sets: {
        session: {
          model: "claude-opus-5",
          budget: { residentTokens: 12000, lines: 200 },
          entries: [
            { path: "CLAUDE.md" },
            { path: ".claude/rules/*.md" },
            { path: ".mcp.json", kind: "tool-defs" },
            { path: "docs/api.md", load: "on-demand" },
          ],
        },
      },
      ignore: ["stale.version-pin"],
      failOn: "enforced",
      today: "auto",
    });
    expect(parsed.sets.session?.entries).toHaveLength(4);
  });

  it("applies defaults: harness claude-code, failOn enforced, today auto", () => {
    const parsed = ChaffConfigSchema.parse(minimal);
    expect(parsed.harness).toBe("claude-code");
    expect(parsed.failOn).toBe("enforced");
    expect(parsed.today).toBe("auto");
    expect(parsed.ignore).toEqual([]);
  });

  it("REJECTS unknown top-level keys", () => {
    expect(() => ChaffConfigSchema.parse({ ...minimal, rules: {} })).toThrow();
  });

  it("REJECTS unknown keys on sets and entries", () => {
    expect(() =>
      ChaffConfigSchema.parse({ sets: { s: { entries: [{ path: "a.md" }], extra: 1 } } })
    ).toThrow();
    expect(() =>
      ChaffConfigSchema.parse({ sets: { s: { entries: [{ path: "a.md", weight: 2 }] } } })
    ).toThrow();
  });

  it("rejects an empty sets object and an empty entries array", () => {
    expect(() => ChaffConfigSchema.parse({ sets: {} })).toThrow();
    expect(() => ChaffConfigSchema.parse({ sets: { s: { entries: [] } } })).toThrow();
  });

  it("rejects a non-ISO today", () => {
    expect(() => ChaffConfigSchema.parse({ ...minimal, today: "yesterday" })).toThrow();
  });

  it("defineConfig is identity — validation happens at the boundary, not in the helper", () => {
    const input = { sets: { s: { entries: [{ path: "a.md" }] } } };
    expect(defineConfig(input)).toBe(input);
  });
});
