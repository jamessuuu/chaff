import { describe, expect, it } from "vitest";

import { parseMarkdown } from "./parse.js";

describe("parseMarkdown — block HTML comment detection (SPEC §2 Decision 2)", () => {
  it("finds a comment that is a direct child of the root", () => {
    const doc = parseMarkdown("# T\n\n<!-- top-level note -->\n\nbody text.\n");
    expect(doc.blockHtmlComments).toHaveLength(1);
  });

  it("finds a comment nested inside a blockquote (M3: was root-children-only)", () => {
    const doc = parseMarkdown(
      "# T\n\n> quoted line.\n>\n> <!-- nested maintainer note -->\n>\n> more quoted text.\n"
    );
    expect(doc.blockHtmlComments).toHaveLength(1);
  });

  it("finds a comment nested inside a list item", () => {
    const doc = parseMarkdown(
      "# T\n\n- item one\n\n  <!-- nested maintainer note -->\n\n- item two\n"
    );
    expect(doc.blockHtmlComments).toHaveLength(1);
  });

  it("finds a comment nested two levels deep (list item inside a blockquote)", () => {
    const doc = parseMarkdown(
      "# T\n\n> - item one\n>\n>   <!-- deeply nested maintainer note -->\n>\n> - item two\n"
    );
    expect(doc.blockHtmlComments).toHaveLength(1);
  });

  it("does NOT match a comment written inline mid-paragraph (phrasing content, not a block)", () => {
    const doc = parseMarkdown("# T\n\nSome text <!-- inline aside --> continues on the same line.\n");
    expect(doc.blockHtmlComments).toHaveLength(0);
  });
});
