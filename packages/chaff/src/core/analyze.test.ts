import { describe, expect, it } from "vitest";

import { analyze } from "./analyze.js";
import { ChaffError } from "./errors.js";
import { extractImportRefs } from "./imports.js";
import { buildLineIndex, normalizeText, utf8Length } from "./normalize.js";
import { parseMarkdown } from "./parse.js";
import { parseResult } from "./result.js";
import { toCanonicalJson } from "./report/json.js";
import type { ContextSet, Entry, EntryKind } from "./types.js";

/** Materialize an entry the way the node loader would, without any I/O. */
function makeEntry(
  text: string,
  opts: { path?: string; kind?: EntryKind; exists?: (p: string) => boolean } = {}
): Entry {
  const normalized = normalizeText(text);
  const doc = parseMarkdown(normalized);
  const refs = extractImportRefs(normalized, doc, buildLineIndex(normalized));
  const existsFn = opts.exists ?? (() => true);
  return {
    path: opts.path ?? "CLAUDE.md",
    kind: opts.kind ?? "claude-md",
    load: "resident",
    origin: "config",
    bytes: utf8Length(normalized),
    text: normalized,
    imports: refs.map((r) => ({
      raw: r.raw,
      path: r.path,
      resolved: r.path,
      exists: existsFn(r.path),
      external: false,
      cycle: false,
      depthExceeded: false,
      charStart: r.charStart,
      charEnd: r.charEnd,
      span: r.span,
    })),
  };
}

function makeSet(entries: Entry[]): ContextSet {
  return { id: "test-set", harness: "claude-code", root: "/virtual", entries };
}

const TODAY = { today: "2026-08-08" };

describe("analyze — import.broken-target", () => {
  it("emits a complete finding for a missing target", () => {
    const set = makeSet([
      makeEntry("see @docs/missing.md for details\n", { exists: () => false }),
    ]);
    const result = analyze(set, TODAY);
    const findings = result.sets[0]?.findings ?? [];
    expect(findings).toHaveLength(1);
    const f = findings[0];
    if (!f) return;
    expect(f.ruleId).toBe("import.broken-target");
    expect(f.tier).toBe("enforced");
    expect(f.evidence).toBe("structural");
    expect(f.severity).toBe("high");
    expect(f.load).toBe("resident");
    expect(f.file).toBe("CLAUDE.md");
    expect(f.message).toContain("@docs/missing.md");
    expect(f.tokens.tokenizer).toBe("o200k_base");
    expect(f.tokens.count).toBeGreaterThan(0);
    expect(f.span.startLine).toBe(1);
    expect(f.span.startCol).toBe(5);
  });

  it("emits nothing when the target exists", () => {
    const set = makeSet([makeEntry("see @docs/present.md for details\n")]);
    const result = analyze(set, TODAY);
    expect(result.sets[0]?.findings).toHaveLength(0);
    expect(result.sets[0]?.score.chaffTokens).toBe(0);
  });

  it("counts the finding span into the chaff numerator", () => {
    const set = makeSet([
      makeEntry("see @docs/missing.md for details\n", { exists: () => false }),
    ]);
    const score = analyze(set, TODAY).sets[0]?.score;
    expect(score).toBeDefined();
    if (!score) return;
    expect(score.chaffTokens).toBeGreaterThan(0);
    expect(score.chaffTokens).toBeLessThan(score.residentTokens);
    expect(score.chaffPct).toBeGreaterThan(0);
  });
});

describe("analyze — HTML-comment accounting (SPEC §2 Decision 2)", () => {
  it("excludes block-level HTML comments from resident tokens", () => {
    // Comment sits on its own line so the stripped text (comment + its
    // newline removed) is byte-identical to the no-comment variant.
    const withComment = makeEntry("# T\n<!-- a long maintainer-only note that should cost nothing -->\nbody text\n");
    const withoutComment = makeEntry("# T\nbody text\n");
    const a = analyze(makeSet([withComment]), TODAY).sets[0]?.profile.resident.tokens;
    const b = analyze(makeSet([withoutComment]), TODAY).sets[0]?.profile.resident.tokens;
    expect(a).toBe(b);
  });

  // M3 regression (Medium 3): the detector used to scan only root's direct
  // children, so a comment nested inside a blockquote or list item was left
  // in place and counted fully resident. A blockquote's ">" marker on the
  // comment's own line survives stripping (it is quote syntax, not part of
  // the html node's range), so the nested variant costs exactly one more
  // ref token than the no-comment baseline — nowhere near the ~10 tokens
  // the comment's own words would add if it were not stripped at all.
  it("excludes a block-level HTML comment nested inside a blockquote from resident tokens", () => {
    const withComment = makeEntry(
      "# T\n\n> quoted line.\n> <!-- a long maintainer-only note that should cost nothing -->\n> more quoted text.\n"
    );
    const withoutComment = makeEntry("# T\n\n> quoted line.\n> more quoted text.\n");
    const a = analyze(makeSet([withComment]), TODAY).sets[0]?.profile.resident.tokens ?? 0;
    const b = analyze(makeSet([withoutComment]), TODAY).sets[0]?.profile.resident.tokens ?? 0;
    expect(a - b).toBeLessThanOrEqual(1);
  });

  it("excludes a block-level HTML comment nested inside a list item from resident tokens", () => {
    const withComment = makeEntry(
      "# T\n\n- item one\n\n  <!-- a long maintainer-only note that should cost nothing -->\n\n- item two\n"
    );
    const withoutComment = makeEntry("# T\n\n- item one\n\n- item two\n");
    const a = analyze(makeSet([withComment]), TODAY).sets[0]?.profile.resident.tokens ?? 0;
    const b = analyze(makeSet([withoutComment]), TODAY).sets[0]?.profile.resident.tokens ?? 0;
    expect(a - b).toBeLessThanOrEqual(1);
  });
});

describe("analyze — memory.index-over-read-limit", () => {
  const lines = Array.from(
    { length: 210 },
    (_, i) => `- note ${String(i + 1).padStart(3, "0")}: keep the index short`
  );
  const memoryText = `${lines.join("\n")}\n`;

  it("counts dropped tokens as dropped, not resident, and raises the finding", () => {
    const set = makeSet([makeEntry(memoryText, { path: "MEMORY.md", kind: "memory-index" })]);
    const result = analyze(set, TODAY);
    const s = result.sets[0];
    expect(s).toBeDefined();
    if (!s) return;
    expect(s.findings).toHaveLength(1);
    const f = s.findings[0];
    if (!f) return;
    expect(f.ruleId).toBe("memory.index-over-read-limit");
    expect(f.tier).toBe("enforced");
    expect(f.evidence).toBe("structural");
    expect(f.span.startLine).toBe(201);
    expect(f.span.startCol).toBe(1);
    expect(s.profile.dropped.tokens).toBeGreaterThan(0);
    expect(f.tokens.count).toBe(s.profile.dropped.tokens);
    expect(f.message).toContain("o200k_base");
  });

  it("keeps the dropped region OUT of the chaff numerator (Decision 6: dropped is excluded)", () => {
    const set = makeSet([makeEntry(memoryText, { path: "MEMORY.md", kind: "memory-index" })]);
    const score = analyze(set, TODAY).sets[0]?.score;
    expect(score?.chaffTokens).toBe(0);
    expect(score?.chaffPct).toBe(0);
  });
});

describe("analyze — boundaries and determinism plumbing", () => {
  it("rejects a malformed --today with CONFIG_INVALID", () => {
    const set = makeSet([makeEntry("hello\n")]);
    expect(() => analyze(set, { today: "not-a-date" })).toThrow(ChaffError);
    try {
      analyze(set, { today: "not-a-date" });
    } catch (err) {
      expect(err instanceof ChaffError && err.code).toBe("CONFIG_INVALID");
    }
  });

  it("pins analyzedAt when today is pinned", () => {
    const set = makeSet([makeEntry("hello\n")]);
    const result = analyze(set, TODAY);
    expect(result.analyzedAt).toBe("2026-08-08T00:00:00.000Z");
  });

  it("routes invalid YAML frontmatter to notAnalyzed (SPEC §9), excluded from the denominator", () => {
    const set = makeSet([makeEntry("---\n: : :\nbroken: [\n---\n\nbody\n")]);
    const result = analyze(set, TODAY);
    const s = result.sets[0];
    expect(s?.notAnalyzed).toHaveLength(1);
    expect(s?.notAnalyzed[0]?.reason).toContain("frontmatter");
    expect(s?.profile.resident.tokens).toBe(0);
    expect(s?.findings).toHaveLength(0);
  });

  it("round-trips through the canonical JSON write + read boundary", () => {
    const set = makeSet([
      makeEntry("see @docs/missing.md for details\n", { exists: () => false }),
    ]);
    const result = analyze(set, TODAY);
    const json = toCanonicalJson(result);
    expect(json.endsWith("\n")).toBe(true);
    const reread = parseResult(JSON.parse(json));
    expect(reread).toEqual(result);
  });
});
