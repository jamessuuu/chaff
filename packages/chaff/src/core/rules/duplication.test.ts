import { describe, expect, it } from "vitest";

import { buildLineIndex, normalizeText } from "../normalize.js";
import { parseMarkdown } from "../parse.js";
import { extractSections, maskText } from "../prose.js";
import type { Entry } from "../types.js";
import type { EntryRuleContext } from "./checks.js";
import { checkDuplication } from "./duplication.js";

function ctxFor(path: string, text: string, load: "resident" | "on-demand" = "resident"): EntryRuleContext {
  const normalized = normalizeText(text);
  const doc = parseMarkdown(normalized);
  const entry: Entry = { path, kind: "claude-md", load, origin: "config", bytes: 0, text: normalized };
  return {
    entry,
    doc,
    lineStarts: buildLineIndex(normalized),
    prose: maskText(normalized, doc.importMask),
    sections: extractSections(normalized, doc),
    today: "2026-08-08",
  };
}

const DOCTRINE =
  "Never mix worlds: no cross-world data, repos, accounts, or client material. " +
  "A request spanning worlds is split into one session per world. " +
  "A new job or employer always becomes a new world via the standard skill, never bolted onto an existing one. " +
  "Billing is not a routing signal for any of this.\n";

const DIFFERENT =
  "Route every incoming task by reading the registry first. " +
  "Open individual charters only for the members you actually invoke. " +
  "Stay solo when a skill covers the work, because that is cheapest. " +
  "Fan out to a board only when the routing table explicitly says so.\n";

describe("duplication (heuristic: 5-gram shingles, Jaccard ≥ 0.8, sections ≥ 30 words)", () => {
  it("cross-file: near-identical sections in two co-loading resident files", () => {
    const a = ctxFor("CLAUDE.md", `# Worlds\n\n${DOCTRINE}`);
    const b = ctxFor("AGENTS.md", `# Doctrine\n\n${DOCTRINE}`);
    const f = checkDuplication([a, b]);
    expect(f).toHaveLength(1);
    expect(f[0]?.ruleId).toBe("duplication.cross-file");
    expect(f[0]?.file).toBe("AGENTS.md"); // the LATER occurrence is flagged
    expect(f[0]?.message).toContain("CLAUDE.md");
  });

  it("within-file: the same section restated later in one file", () => {
    const a = ctxFor("CLAUDE.md", `# Worlds\n\n${DOCTRINE}\n# Worlds again\n\n${DOCTRINE}`);
    const f = checkDuplication([a]);
    expect(f).toHaveLength(1);
    expect(f[0]?.ruleId).toBe("duplication.within-file");
  });

  it("near-miss: same topic, different sentences → below threshold, no finding", () => {
    const a = ctxFor("CLAUDE.md", `# Worlds\n\n${DOCTRINE}`);
    const b = ctxFor("AGENTS.md", `# Routing\n\n${DIFFERENT}`);
    expect(checkDuplication([a, b])).toHaveLength(0);
  });

  it("short sections are exempt; on-demand files never participate", () => {
    const short = "Never mix worlds. Split sessions per world.\n";
    const a = ctxFor("CLAUDE.md", `# W\n\n${short}`);
    const b = ctxFor("AGENTS.md", `# W\n\n${short}`);
    expect(checkDuplication([a, b])).toHaveLength(0);
    const c = ctxFor("CLAUDE.md", `# Worlds\n\n${DOCTRINE}`);
    const d = ctxFor("docs/notes.md", `# Worlds\n\n${DOCTRINE}`, "on-demand");
    expect(checkDuplication([c, d])).toHaveLength(0);
  });
});
