import { describe, expect, it } from "vitest";

import {
  buildLineIndex,
  byteOffsetAt,
  makeSpan,
  normalizeText,
  positionAt,
  utf8Length,
} from "./normalize.js";

describe("normalizeText", () => {
  it("strips a leading BOM", () => {
    expect(normalizeText("﻿# hi\n")).toBe("# hi\n");
  });

  it("normalizes CRLF and lone CR to LF", () => {
    expect(normalizeText("a\r\nb\rc\n")).toBe("a\nb\nc\n");
  });

  it("keeps a non-leading BOM-like char (only position 0 is a BOM)", () => {
    expect(normalizeText("a﻿b")).toBe("a﻿b");
  });
});

describe("byte accounting", () => {
  it("utf8Length counts multibyte characters", () => {
    expect(utf8Length("abc")).toBe(3);
    expect(utf8Length("é")).toBe(2);
    expect(utf8Length("🚂")).toBe(4);
  });

  it("byteOffsetAt maps char offsets to UTF-8 byte offsets", () => {
    const text = "é@x";
    expect(byteOffsetAt(text, 0)).toBe(0);
    expect(byteOffsetAt(text, 1)).toBe(2);
    expect(byteOffsetAt(text, 2)).toBe(3);
  });
});

describe("line index + spans", () => {
  it("positionAt returns 1-based line/col", () => {
    const text = "one\ntwo\nthree";
    const idx = buildLineIndex(text);
    expect(positionAt(idx, 0)).toEqual({ line: 1, col: 1 });
    expect(positionAt(idx, 4)).toEqual({ line: 2, col: 1 });
    expect(positionAt(idx, 6)).toEqual({ line: 2, col: 3 });
    expect(positionAt(idx, 8)).toEqual({ line: 3, col: 1 });
  });

  it("makeSpan carries both line/col and byte offsets", () => {
    const text = "é line\n@a.md rest\n";
    const idx = buildLineIndex(text);
    // "@a.md" starts at char 7 (line 2 col 1); é is 2 bytes.
    const span = makeSpan(text, idx, 7, 12);
    expect(span).toEqual({
      startLine: 2,
      startCol: 1,
      endLine: 2,
      endCol: 6,
      byteStart: 8,
      byteEnd: 13,
    });
  });
});
