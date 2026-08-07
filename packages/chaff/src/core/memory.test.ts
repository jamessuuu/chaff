import { describe, expect, it } from "vitest";

import { computeMemoryCut, MEMORY_BYTE_LIMIT, MEMORY_LINE_LIMIT } from "./memory.js";
import { parseMarkdown } from "./parse.js";

function cut(text: string) {
  return computeMemoryCut(text, parseMarkdown(text));
}

function contentLines(n: number, from = 1): string {
  const lines: string[] = [];
  for (let i = from; i < from + n; i++) {
    lines.push(`- note ${String(i).padStart(3, "0")}: details belong in topic files`);
  }
  return `${lines.join("\n")}\n`;
}

describe("computeMemoryCut (documented 200-line / 25KB read limit)", () => {
  it("keeps a file exactly at the line limit intact", () => {
    const text = contentLines(MEMORY_LINE_LIMIT);
    const result = cut(text);
    expect(result.reason).toBeNull();
    expect(result.dropped).toBe("");
    expect(result.kept).toBe(text);
  });

  it("cuts at the 201st line, on a line boundary", () => {
    const text = contentLines(205);
    const result = cut(text);
    expect(result.reason).toBe("lines");
    expect(result.kept.split("\n").filter((l) => l.length > 0)).toHaveLength(200);
    expect(result.dropped.startsWith("- note 201:")).toBe(true);
    expect(result.dropped.split("\n").filter((l) => l.length > 0)).toHaveLength(5);
  });

  it("cuts at the byte limit when it comes first, dropping the crossing line whole", () => {
    // 30 lines of 1000 bytes each; the cap (25600) is crossed inside line 26.
    const line = `${"x".repeat(999)}\n`;
    const text = line.repeat(30);
    const result = cut(text);
    expect(result.reason).toBe("bytes");
    expect(result.kept.length).toBe(25 * 1000);
    expect(result.kept.length).toBeLessThanOrEqual(MEMORY_BYTE_LIMIT);
    expect(result.dropped.length).toBe(5 * 1000);
  });

  it("strips frontmatter and block HTML comments BEFORE measuring", () => {
    // 3 frontmatter lines + 1 comment line + exactly 200 content lines:
    // raw file is 204 lines, but the measured (stripped) text is 200.
    const text = `---\nkind: memory\n---\n<!-- maintainer note -->\n${contentLines(MEMORY_LINE_LIMIT)}`;
    const result = cut(text);
    expect(result.reason).toBeNull();
    expect(result.dropped).toBe("");
  });

  it("maps the cut back to the ORIGINAL file offset (spans reference the file, not the stripped view)", () => {
    const fm = "---\nkind: memory\n---\n";
    const body = contentLines(202);
    const text = fm + body;
    const result = cut(text);
    expect(result.reason).toBe("lines");
    // The dropped region starts at note 201 in the original text.
    const expectedOffset = text.indexOf("- note 201:");
    expect(result.cutOriginalOffset).toBe(expectedOffset);
  });
});
