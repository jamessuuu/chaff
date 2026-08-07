import { describe, expect, it } from "vitest";

import { extractImportRefs } from "./imports.js";
import { buildLineIndex } from "./normalize.js";
import { parseMarkdown } from "./parse.js";

function refs(text: string) {
  return extractImportRefs(text, parseMarkdown(text), buildLineIndex(text));
}

describe("extractImportRefs (documented Claude Code semantics)", () => {
  it("matches @path at line start and after whitespace", () => {
    const found = refs("@docs/a.md\nsee @docs/b.md here\n");
    expect(found.map((r) => r.path)).toEqual(["docs/a.md", "docs/b.md"]);
  });

  it("computes exact spans", () => {
    const found = refs("see @docs/b.md here\n");
    expect(found).toHaveLength(1);
    expect(found[0]?.span).toEqual({
      startLine: 1,
      startCol: 5,
      endLine: 1,
      endCol: 15,
      byteStart: 4,
      byteEnd: 14,
    });
  });

  it("supports absolute and home-relative paths as written", () => {
    const found = refs("root @/etc/rules.md and home @~/.claude/CLAUDE.md\n");
    expect(found.map((r) => r.path)).toEqual(["/etc/rules.md", "~/.claude/CLAUDE.md"]);
  });

  it("skips fenced code blocks (documented behavior)", () => {
    const found = refs("```\n@docs/fenced.md\n```\n\nreal: @docs/real.md\n");
    expect(found.map((r) => r.path)).toEqual(["docs/real.md"]);
  });

  it("skips inline code spans (documented behavior)", () => {
    const found = refs("the `@docs/span.md` token is code, @docs/real.md is not\n");
    expect(found.map((r) => r.path)).toEqual(["docs/real.md"]);
  });

  it("skips frontmatter and block-level HTML comments (never injected)", () => {
    const text = "---\nnote: '@docs/fm.md'\n---\n\n<!-- see @docs/comment.md -->\n\n@docs/real.md\n";
    expect(refs(text).map((r) => r.path)).toEqual(["docs/real.md"]);
  });

  it("does not match an email address (@ not preceded by whitespace)", () => {
    expect(refs("contact sam@example.com today\n")).toHaveLength(0);
  });

  it("trims trailing sentence punctuation from the path", () => {
    const found = refs("rules live in @docs/style.md. Also @docs/api.md).\n");
    expect(found.map((r) => r.path)).toEqual(["docs/style.md", "docs/api.md"]);
  });

  it("does not match @ preceded by a non-whitespace character (contract: line start or whitespace only)", () => {
    expect(refs("wrapped (@docs/paren.md) stays out\n")).toHaveLength(0);
  });

  it("raw always includes the leading @ and matches the trimmed path", () => {
    const first = refs("see @docs/style.md.\n")[0];
    expect(first).toBeDefined();
    if (!first) return;
    expect(first.raw).toBe("@docs/style.md");
    expect(first.charEnd - first.charStart).toBe("@docs/style.md".length);
  });
});
