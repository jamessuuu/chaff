import { describe, expect, it } from "vitest";

import { analyze } from "../analyze.js";
import { formatGithub, formatGithubSummary } from "./github.js";
import { extractImportRefs } from "../imports.js";
import { buildLineIndex, normalizeText, utf8Length } from "../normalize.js";
import { parseMarkdown } from "../parse.js";
import type { ContextSet, Entry } from "../types.js";

function setFor(text: string): ContextSet {
  const normalized = normalizeText(text);
  const doc = parseMarkdown(normalized);
  const refs = extractImportRefs(normalized, doc, buildLineIndex(normalized));
  const entry: Entry = {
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
      exists: false,
      external: false,
      cycle: false,
      depthExceeded: false,
      charStart: r.charStart,
      charEnd: r.charEnd,
      span: r.span,
    })),
  };
  return { id: "s", harness: "claude-code", root: "/virtual", entries: [entry] };
}

describe("github reporter (SPEC §7: annotations + tier labeled in every line)", () => {
  it("enforced findings annotate as ::error with file/line/col and the tier in the title", () => {
    const result = analyze(setFor("see @docs/missing.md now\n"), { today: "2026-08-08" });
    const out = formatGithub(result);
    expect(out).toContain("::error file=CLAUDE.md,line=1,col=5,endLine=1,endColumn=21");
    expect(out).toContain("title=chaff import.broken-target [enforced · structural · high]");
    expect(out).toContain("[enforced · structural] @docs/missing.md — import target not found");
  });

  it("heuristic findings annotate as ::notice, labeled unmeasured", () => {
    const result = analyze(setFor("shipped on 2020-01-01, allegedly\n"), { today: "2026-08-08" });
    const out = formatGithub(result);
    expect(out).toContain("::notice ");
    expect(out).toContain("[heuristic · unmeasured]");
  });

  it("clean result emits no annotations", () => {
    const result = analyze(setFor("nothing here\n"), { today: "2026-08-08" });
    expect(formatGithub(result)).toBe("");
  });

  it("job summary carries resident tokens, chaff score, and per-tier counts", () => {
    const result = analyze(setFor("see @docs/missing.md now\n"), { today: "2026-08-08" });
    const summary = formatGithubSummary(result);
    expect(summary).toContain("| set | resident | chaff");
    expect(summary).toMatch(/\| s \| [\d,]+ ref tok \(o200k_base\) \| [\d,]+ \/ [\d,]+ = \d+\.\d% \| 1 \| 0 \|/);
  });
});
