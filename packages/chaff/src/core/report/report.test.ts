import { describe, expect, it } from "vitest";

import { analyze } from "../analyze.js";
import { extractImportRefs } from "../imports.js";
import { buildLineIndex, normalizeText, utf8Length } from "../normalize.js";
import { parseMarkdown } from "../parse.js";
import { formatText } from "./text.js";
import { toCanonicalJson } from "./json.js";
import type { ContextSet, Entry } from "../types.js";

function entryFor(text: string, exists: boolean): Entry {
  const normalized = normalizeText(text);
  const doc = parseMarkdown(normalized);
  const refs = extractImportRefs(normalized, doc, buildLineIndex(normalized));
  return {
    path: "CLAUDE.md",
    kind: "claude-md",
    load: "resident",
    origin: "config",
    bytes: utf8Length(normalized),
    text: normalized,
    imports: refs.map((r) => ({
      raw: r.raw,
      path: r.path,
      resolved: r.path,
      exists,
      external: false,
      cycle: false,
      depthExceeded: false,
      charStart: r.charStart,
      charEnd: r.charEnd,
      span: r.span,
    })),
  };
}

function setFor(text: string, exists: boolean): ContextSet {
  return { id: "CLAUDE.md", harness: "claude-code", root: "/virtual", entries: [entryFor(text, exists)] };
}

const TODAY = { today: "2026-08-08" };

describe("text reporter (SPEC §7 shape, tokenizer honesty §11)", () => {
  it("names the tokenizer on every line that carries a token number", () => {
    const out = formatText(analyze(setFor("see @docs/missing.md now\n", false), TODAY));
    for (const line of out.split("\n")) {
      if (/\bref tok\b/.test(line)) {
        expect(line, `token number without tokenizer name: ${line}`).toContain("(o200k_base)");
      }
    }
    expect(out).toMatch(/RESIDENT\s+[\d,]+ ref tok \(o200k_base\)/);
  });

  it("prints rule id, tier, evidence, severity, and file:line:col per finding", () => {
    const out = formatText(analyze(setFor("see @docs/missing.md now\n", false), TODAY));
    expect(out).toContain("import.broken-target  [enforced · structural · high]  resident  CLAUDE.md:1:5");
    expect(out).toContain("@docs/missing.md — import target not found: docs/missing.md");
  });

  it("always prints the absolute chaff numerator beside the percentage (Decision 6)", () => {
    const out = formatText(analyze(setFor("see @docs/missing.md now\n", false), TODAY));
    expect(out).toMatch(/CHAFF\s+[\d,]+ \/ [\d,]+ ref tok \(o200k_base\) = \d+\.\d%/);
  });

  it("marks a clean run as clean", () => {
    const out = formatText(analyze(setFor("nothing to see\n", true), TODAY));
    expect(out).toContain("FINDINGS (0) · clean");
  });
});

describe("json reporter", () => {
  it("is canonical: trailing newline, stable serialization", () => {
    const result = analyze(setFor("see @docs/missing.md now\n", false), TODAY);
    const a = toCanonicalJson(result);
    const b = toCanonicalJson(result);
    expect(a).toBe(b);
    expect(a.endsWith("\n")).toBe(true);
    expect(JSON.parse(a)).toEqual(result);
  });
});
