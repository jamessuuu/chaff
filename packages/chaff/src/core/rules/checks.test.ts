import { describe, expect, it } from "vitest";

import { buildLineIndex, normalizeText } from "../normalize.js";
import { parseMarkdown } from "../parse.js";
import { extractSections, maskText } from "../prose.js";
import type { Entry, EntryKind } from "../types.js";
import {
  checkCacheVolatile,
  checkEnumerationMismatch,
  checkNarrativeSections,
  checkSkillDescription,
  checkStaleDates,
  checkToolDrift,
  checkVersionPins,
  type EntryRuleContext,
} from "./checks.js";
import { sniffToolDefs } from "../tooldefs.js";

const TODAY = "2026-08-08";

function ctxFor(text: string, kind: EntryKind = "claude-md", today: string | null = TODAY): EntryRuleContext {
  const normalized = normalizeText(text);
  const doc = parseMarkdown(normalized);
  const entry: Entry = {
    path: "CLAUDE.md",
    kind,
    load: "resident",
    origin: "config",
    bytes: 0,
    text: normalized,
  };
  return {
    entry,
    doc,
    lineStarts: buildLineIndex(normalized),
    prose: maskText(normalized, doc.importMask),
    sections: extractSections(normalized, doc),
    today: today ?? undefined,
  };
}

describe("stale.date-reference (heuristic; --today-relative)", () => {
  it("flags an ISO date older than 180 days, span on the date", () => {
    const f = checkStaleDates(ctxFor("verified on 2026-01-01 by hand\n"));
    expect(f).toHaveLength(1);
    expect(f[0]?.tier).toBe("heuristic");
    expect(f[0]?.evidence).toBe("unmeasured");
    expect(f[0]?.message).toContain("2026-01-01");
    expect(f[0]?.message).toContain("219 days old");
    expect(f[0]?.span.startCol).toBe(13);
  });

  it("stays quiet for fresh dates, future dates, dates in code, and non-dates", () => {
    expect(checkStaleDates(ctxFor("verified on 2026-07-20\n"))).toHaveLength(0);
    expect(checkStaleDates(ctxFor("due 2027-01-01\n"))).toHaveLength(0);
    expect(checkStaleDates(ctxFor("```\nold 2020-01-01\n```\n"))).toHaveLength(0);
    expect(checkStaleDates(ctxFor("`2020-01-01` in a span\n"))).toHaveLength(0);
    expect(checkStaleDates(ctxFor("figure 2020-13-40 is not a date\n"))).toHaveLength(0);
  });

  it("is skipped entirely when today is not pinned", () => {
    expect(checkStaleDates(ctxFor("old 2020-01-01\n", "claude-md", null))).toHaveLength(0);
  });
});

describe("stale.version-pin (heuristic)", () => {
  it("flags vN.N.N and N.N.N.N pins in prose", () => {
    expect(checkVersionPins(ctxFor("pinned to 2.1.220 today\n"))).toHaveLength(1);
    expect(checkVersionPins(ctxFor("runs v1.2.3 fine\n"))).toHaveLength(1);
    expect(checkVersionPins(ctxFor("build 10.0.26200.1 works\n"))).toHaveLength(1);
  });

  it("ignores two-part numbers, dates, and versions in code", () => {
    expect(checkVersionPins(ctxFor("about 1.5 hours\n"))).toHaveLength(0);
    expect(checkVersionPins(ctxFor("on 2026-01-01 we shipped\n"))).toHaveLength(0);
    expect(checkVersionPins(ctxFor("`npm i pkg@2.1.220`\n"))).toHaveLength(0);
  });
});

describe("count.enumeration-mismatch (heuristic)", () => {
  const LIST3 = "- personal\n- freelance\n- lift\n";

  it("flags a count that contradicts the list that follows", () => {
    const f = checkEnumerationMismatch(ctxFor(`THREE worlds live here:\n\n${LIST3}- extra\n`));
    expect(f).toHaveLength(1);
    expect(f[0]?.message).toContain('"THREE worlds"');
    expect(f[0]?.message).toContain("4 items");
  });

  it("accepts a matching count, and headings work too", () => {
    expect(checkEnumerationMismatch(ctxFor(`Three worlds:\n\n${LIST3}`))).toHaveLength(0);
    const f = checkEnumerationMismatch(ctxFor(`## Two worlds\n\n${LIST3}`));
    expect(f).toHaveLength(1);
  });

  it("only the LAST sentence of the preceding block counts", () => {
    const text = `The three worlds are isolated. Contact these people:\n\n- sam\n- alex\n`;
    expect(checkEnumerationMismatch(ctxFor(text))).toHaveLength(0);
  });

  it("ignores counts with stopword pseudo-nouns and lists without a preceding count", () => {
    expect(checkEnumerationMismatch(ctxFor(`two is enough:\n\n${LIST3}`))).toHaveLength(0);
    expect(checkEnumerationMismatch(ctxFor(`Things to do:\n\n${LIST3}`))).toHaveLength(0);
  });
});

describe("cache.volatile-before-static (heuristic)", () => {
  const bulk = "Keep replies short. Use the standard template. Never skip review.\n".repeat(40);

  it("flags a dated status section at the top of a long file", () => {
    const text = `# Status\n\nAs of 2026-08-01, running 2.1.220 (updated 2026-08-05).\n\n# Doctrine\n\n${bulk}`;
    const f = checkCacheVolatile(ctxFor(text));
    expect(f).toHaveLength(1);
    expect(f[0]?.message).toContain("volatile markers");
    expect(f[0]?.span.startLine).toBe(1);
  });

  it("stays quiet when the volatile section is at the bottom, or the file is small", () => {
    const bottom = `# Doctrine\n\n${bulk}\n# Status\n\nAs of 2026-08-01, running 2.1.220.\n`;
    expect(checkCacheVolatile(ctxFor(bottom))).toHaveLength(0);
    const small = `# Status\n\nAs of 2026-08-01, running 2.1.220.\n\nshort file\n`;
    expect(checkCacheVolatile(ctxFor(small))).toHaveLength(0);
  });
});

describe("skill.description-not-routing-shaped (heuristic)", () => {
  const skill = (desc: string): EntryRuleContext =>
    ctxFor(`---\nname: x\ndescription: ${desc}\n---\n\n# Body\n\ndoes things\n`, "skill");

  it("flags a description with no trigger condition, span on the description line", () => {
    const f = checkSkillDescription(skill("Accessibility conformance pass."), "Accessibility conformance pass.");
    expect(f).toHaveLength(1);
    expect(f[0]?.span.startLine).toBe(3);
    expect(f[0]?.message).toContain("no trigger condition");
  });

  it("accepts a routing-shaped description", () => {
    const desc = "Audit accessibility. Use before any public launch.";
    expect(checkSkillDescription(skill(desc), desc)).toHaveLength(0);
  });

  it("flags a missing description", () => {
    const ctx = ctxFor("---\nname: x\n---\n\nbody\n", "skill");
    const f = checkSkillDescription(ctx, "");
    expect(f).toHaveLength(1);
    expect(f[0]?.message).toContain("no frontmatter description");
  });
});

describe("structure.narrative-section (heuristic)", () => {
  const narrative =
    "# History\n\n" +
    "The project began as a small experiment in the summer. " +
    "It grew slowly over several months of quiet iteration. " +
    "The team learned a great deal about parsing along the way. " +
    "Those lessons shaped the architecture that exists here now. " +
    "Its story explains many of the quirks a reader will notice.\n";

  it("flags a long section with zero imperative sentences", () => {
    const f = checkNarrativeSections(ctxFor(narrative));
    expect(f).toHaveLength(1);
    expect(f[0]?.message).toContain("zero imperatives");
  });

  it("one imperative sentence clears the section", () => {
    const withImperative = narrative.replace(
      "Its story explains many of the quirks a reader will notice.",
      "Read the parser module before touching spans."
    );
    expect(checkNarrativeSections(ctxFor(withImperative))).toHaveLength(0);
  });

  it("modal doctrine (must/should/never) counts as imperative", () => {
    const modal = narrative.replace(
      "Its story explains many of the quirks a reader will notice.",
      "Spans must always index the normalized text."
    );
    expect(checkNarrativeSections(ctxFor(modal))).toHaveLength(0);
  });

  it("short sections are exempt", () => {
    expect(checkNarrativeSections(ctxFor("# Note\n\nA short history, nothing more.\n"))).toHaveLength(0);
  });
});

describe("tool.schema-description-drift (structural)", () => {
  function driftFor(tools: unknown): ReturnType<typeof checkToolDrift> {
    const text = JSON.stringify(tools, null, 2) + "\n";
    const entry: Entry = {
      path: "tools.json",
      kind: "tool-defs",
      load: "resident",
      origin: "config",
      bytes: 0,
      text,
    };
    const sniffed = sniffToolDefs(text);
    if (sniffed.shape !== "anthropic" && sniffed.shape !== "mcp" && sniffed.shape !== "openai") {
      throw new Error(`fixture drift: sniffed ${sniffed.shape}`);
    }
    return checkToolDrift(entry, buildLineIndex(text), sniffed.tools);
  }

  it("forward drift: a documented multi-word param absent from the schema", () => {
    const f = driftFor([
      {
        name: "search",
        description: "Search things. Use `page_size` to control pagination.",
        input_schema: { type: "object", properties: { query: { type: "string" } } },
      },
    ]);
    expect(f).toHaveLength(1);
    expect(f[0]?.tier).toBe("enforced");
    expect(f[0]?.evidence).toBe("structural");
    expect(f[0]?.message).toContain("`page_size`");
  });

  it("forward drift requires an adjacent parameter cue, not just a qualifying backtick token (Critical 2 fix)", () => {
    // Regression fixture for the reviewer's exact repro: a legitimate
    // description mentioning other tools' conventions by name in prose,
    // with no claim that THIS tool's schema has them.
    const f = driftFor([
      {
        name: "run_job",
        description:
          "Runs a background job immediately and returns its id. Other tools in this API follow the `dry_run` and `max_retries` conventions; this endpoint does not support either and always executes for real.",
        input_schema: {
          type: "object",
          properties: { job_name: { type: "string" } },
          required: ["job_name"],
        },
      },
    ]);
    expect(f).toHaveLength(0);
  });

  it("forward drift still fires for each of the documented parameter cue shapes", () => {
    const cues = [
      "Pass `dry_run` to skip side effects.",
      "Set the `max_retries` parameter to control retry count.",
      "Provide `api_key` (required) to authenticate.",
    ];
    for (const description of cues) {
      const f = driftFor([
        {
          name: "call",
          description,
          input_schema: { type: "object", properties: { job_name: { type: "string" } } },
        },
      ]);
      expect(f, description).toHaveLength(1);
    }
  });

  it("reverse drift: a required param missing from a description that documents peers", () => {
    const f = driftFor([
      {
        name: "search",
        description: "Search. `query` is the text to match.",
        input_schema: {
          type: "object",
          properties: { query: { type: "string" }, corpus_id: { type: "string" } },
          required: ["query", "corpus_id"],
        },
      },
    ]);
    expect(f).toHaveLength(1);
    expect(f[0]?.message).toContain("`corpus_id`");
  });

  it("false-negative by contract: single-word tokens, enum values, tool names, stoplist", () => {
    expect(
      driftFor([
        {
          name: "render",
          description:
            "Render output. Set the format to `json` or `markdown`; `render` calls `limit` unbounded when `auto`.",
          input_schema: {
            type: "object",
            properties: { format: { type: "string", enum: ["json", "markdown"] } },
          },
        },
      ])
    ).toHaveLength(0);
  });

  it("clean matching tools produce nothing (all shapes)", () => {
    expect(
      driftFor([
        {
          name: "search",
          description: "Search the corpus. `query` is required; `page_size` caps results.",
          input_schema: {
            type: "object",
            properties: { query: { type: "string" }, page_size: { type: "number" } },
            required: ["query"],
          },
        },
      ])
    ).toHaveLength(0);
    expect(
      driftFor([
        {
          type: "function",
          function: {
            name: "lookup",
            description: "Look up a record by `record_id`.",
            parameters: { type: "object", properties: { record_id: { type: "string" } } },
          },
        },
      ])
    ).toHaveLength(0);
  });
});
