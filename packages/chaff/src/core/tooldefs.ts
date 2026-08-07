/**
 * Tool-definition shape sniffing (SPEC §3): by SHAPE, never by filename.
 * Recognized: Anthropic `[{name, description, input_schema}]`, MCP
 * `tools/list` (`{tools:[{name, description, inputSchema, …}]}`), OpenAI
 * `{type:"function",function:{…}}` (single or array), and `.mcp.json`
 * server blocks. Unrecognized JSON is skipped WITH a printed reason —
 * never silently, never guessed.
 */
import { z } from "zod";

import type { CharRange } from "./parse.js";

const JsonSchemaObject = z.looseObject({
  properties: z.record(z.string(), z.looseObject({})).optional(),
  required: z.array(z.string()).optional(),
});

const AnthropicToolSchema = z.looseObject({
  name: z.string().min(1),
  description: z.string().optional(),
  input_schema: JsonSchemaObject,
});

const McpListSchema = z.looseObject({
  tools: z.array(
    z.looseObject({
      name: z.string().min(1),
      description: z.string().optional(),
      inputSchema: JsonSchemaObject.optional(),
    })
  ),
});

const OpenAiFunctionSchema = z.looseObject({
  type: z.literal("function"),
  function: z.looseObject({
    name: z.string().min(1),
    description: z.string().optional(),
    parameters: JsonSchemaObject.optional(),
  }),
});

const McpServersSchema = z.looseObject({
  mcpServers: z.record(z.string(), z.looseObject({})),
});

export interface NormalizedTool {
  name: string;
  description: string;
  /** inputSchema property names. */
  properties: string[];
  /** inputSchema required property names. */
  required: string[];
  /** Every enum value string found anywhere in the schema's properties. */
  enumValues: string[];
  /** Char range of the first `"name"` occurrence in the raw JSON text (span anchor). */
  nameRange: CharRange | null;
}

export type SniffedToolDefs =
  | { shape: "anthropic" | "mcp" | "openai"; tools: NormalizedTool[] }
  | { shape: "mcp-servers" }
  | { shape: "unrecognized"; reason: string }
  | { shape: "invalid-json"; reason: string };

function collectEnumValues(schema: unknown): string[] {
  const out: string[] = [];
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "enum" && Array.isArray(value)) {
        for (const v of value) if (typeof v === "string") out.push(v);
      } else {
        visit(value);
      }
    }
  };
  visit(schema);
  return out;
}

function anchorRange(text: string, toolName: string): CharRange | null {
  const idx = text.indexOf(`"${toolName}"`);
  if (idx === -1) return null;
  return { start: idx, end: idx + toolName.length + 2 };
}

function normalize(
  text: string,
  name: string,
  description: string | undefined,
  schema: z.infer<typeof JsonSchemaObject> | undefined
): NormalizedTool {
  return {
    name,
    description: description ?? "",
    properties: Object.keys(schema?.properties ?? {}),
    required: schema?.required ?? [],
    enumValues: collectEnumValues(schema ?? {}),
    nameRange: anchorRange(text, name),
  };
}

export function sniffToolDefs(text: string): SniffedToolDefs {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return {
      shape: "invalid-json",
      reason: `invalid JSON: ${err instanceof Error ? err.message.split("\n")[0] ?? "parse error" : "parse error"}`,
    };
  }

  if (Array.isArray(parsed) && parsed.length > 0) {
    const anthropic = z.array(AnthropicToolSchema).safeParse(parsed);
    if (anthropic.success) {
      return {
        shape: "anthropic",
        tools: anthropic.data.map((t) => normalize(text, t.name, t.description, t.input_schema)),
      };
    }
    const openai = z.array(OpenAiFunctionSchema).safeParse(parsed);
    if (openai.success) {
      return {
        shape: "openai",
        tools: openai.data.map((t) =>
          normalize(text, t.function.name, t.function.description, t.function.parameters)
        ),
      };
    }
  } else if (typeof parsed === "object" && parsed !== null) {
    const mcp = McpListSchema.safeParse(parsed);
    if (mcp.success && "tools" in parsed) {
      return {
        shape: "mcp",
        tools: mcp.data.tools.map((t) => normalize(text, t.name, t.description, t.inputSchema)),
      };
    }
    const single = OpenAiFunctionSchema.safeParse(parsed);
    if (single.success) {
      return {
        shape: "openai",
        tools: [
          normalize(
            text,
            single.data.function.name,
            single.data.function.description,
            single.data.function.parameters
          ),
        ],
      };
    }
    const servers = McpServersSchema.safeParse(parsed);
    if (servers.success && "mcpServers" in parsed) {
      return { shape: "mcp-servers" };
    }
  }

  return {
    shape: "unrecognized",
    reason:
      "unrecognized JSON shape — expected an Anthropic tool array, an MCP tools/list result, an OpenAI function list, or .mcp.json server blocks; skipped, never guessed (SPEC §9)",
  };
}
