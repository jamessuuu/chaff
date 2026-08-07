import { describe, expect, it } from "vitest";

import { sniffToolDefs } from "./tooldefs.js";

describe("tool-def shape sniffing (SPEC §3: by shape, never by filename)", () => {
  it("recognizes an Anthropic tool array", () => {
    const s = sniffToolDefs(
      JSON.stringify([
        { name: "search", description: "d", input_schema: { type: "object", properties: { q: {} }, required: ["q"] } },
      ])
    );
    expect(s.shape).toBe("anthropic");
    if (s.shape !== "anthropic") return;
    expect(s.tools[0]?.name).toBe("search");
    expect(s.tools[0]?.properties).toEqual(["q"]);
    expect(s.tools[0]?.required).toEqual(["q"]);
  });

  it("recognizes an MCP tools/list result", () => {
    const s = sniffToolDefs(
      JSON.stringify({
        tools: [{ name: "fetch", description: "d", inputSchema: { properties: { url: {} } }, annotations: {} }],
      })
    );
    expect(s.shape).toBe("mcp");
    if (s.shape !== "mcp") return;
    expect(s.tools[0]?.properties).toEqual(["url"]);
  });

  it("recognizes OpenAI function shapes (array and single)", () => {
    const one = { type: "function", function: { name: "f", parameters: { properties: { a: {} } } } };
    expect(sniffToolDefs(JSON.stringify([one])).shape).toBe("openai");
    expect(sniffToolDefs(JSON.stringify(one)).shape).toBe("openai");
  });

  it("recognizes .mcp.json server blocks (no tool schemas to check)", () => {
    const s = sniffToolDefs(JSON.stringify({ mcpServers: { search: { command: "npx" } } }));
    expect(s.shape).toBe("mcp-servers");
  });

  it("collects enum values for the drift stopset", () => {
    const s = sniffToolDefs(
      JSON.stringify([
        {
          name: "render",
          input_schema: { properties: { format: { enum: ["json", "markdown"] } } },
        },
      ])
    );
    if (s.shape !== "anthropic") throw new Error("wrong shape");
    expect(s.tools[0]?.enumValues.sort()).toEqual(["json", "markdown"]);
  });

  it("unrecognized JSON is skipped WITH a reason — never guessed (SPEC §9)", () => {
    const s = sniffToolDefs(JSON.stringify({ version: 1, servers: [] }));
    expect(s.shape).toBe("unrecognized");
    if (s.shape !== "unrecognized") return;
    expect(s.reason).toContain("unrecognized JSON shape");
  });

  it("invalid JSON reports the parse failure", () => {
    const s = sniffToolDefs("{ nope");
    expect(s.shape).toBe("invalid-json");
  });
});
