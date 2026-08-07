/**
 * M2 green gate (SPEC §13): profile output for a fixture set matches a
 * hand-computed expectation TO THE TOKEN. The expectation is mechanized
 * hand-computation: every total is re-derived here from the raw fixture
 * files with direct tokenizer calls and plain string arithmetic — never by
 * calling analyze() — and the rendered text is pinned byte-for-byte.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { countTokens } from "gpt-tokenizer/encoding/o200k_base";
import { describe, expect, it } from "vitest";

import { parseResult, runCli } from "chaff";

const dir = fileURLToPath(new URL("./profile-set", import.meta.url));

function read(rel: string): string {
  // The loader normalizes CRLF → LF before counting; mirror that here.
  return readFileSync(`${dir}/${rel}`, "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

async function run(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";
  const code = await runCli(args, {
    stdout: (c) => {
      stdout += c;
    },
    stderr: (c) => {
      stderr += c;
    },
    cwd: dir,
  });
  return { code, stdout, stderr };
}

describe("profiler (M2 gate: hand-computed to the token)", () => {
  // --- Hand computation, from raw files up -------------------------------
  const styleTokens = countTokens(read(".claude/rules/style.md")); // resident rule-md
  const scopedTokens = countTokens(read(".claude/rules/scoped.md")); // paths: → on-demand
  const mcpTokens = countTokens(read(".mcp.json")); // tool-defs, resident
  const apiTokens = countTokens(read("docs/api.md")); // declared on-demand
  const standardsTokens = countTokens(read("docs/standards.md")); // @import, resident

  // CLAUDE.md: the block HTML comment (plus its trailing newline) is
  // stripped before injection (Decision 2).
  const claudeRaw = read("CLAUDE.md");
  const commentBlock = /<!--\n[^]*?-->\n/.exec(claudeRaw)?.[0];
  if (commentBlock === undefined) throw new Error("fixture drift: comment block not found");
  const claudeTokens = countTokens(claudeRaw.replace(commentBlock, ""));
  const commentTokens = countTokens(commentBlock.slice(0, -1)); // sans consumed newline

  // MEMORY.md: first 200 lines load, the rest is dropped (Decision 2).
  const memoryLines = read("MEMORY.md").split("\n");
  const keptText = memoryLines.slice(0, 200).join("\n") + "\n";
  const droppedText = memoryLines.slice(200).join("\n");
  const memoryTokens = countTokens(keptText);
  const droppedTokens = countTokens(droppedText);

  // SKILL.md: body (minus frontmatter) is on-demand; the frontmatter
  // description is the resident part (Decision 1).
  const skillRaw = read(".claude/skills/deploy/SKILL.md");
  const fmEnd = skillRaw.indexOf("---", 3) + "---\n".length;
  const skillBodyTokens = countTokens(skillRaw.slice(fmEnd));
  const descriptionTokens = countTokens("Use when deploying the app to staging or production.");

  const expectedResident =
    styleTokens + mcpTokens + claudeTokens + standardsTokens + memoryTokens + descriptionTokens;
  const expectedOnDemand = scopedTokens + apiTokens + skillBodyTokens;

  it("matches the hand-computed totals to the token (JSON)", async () => {
    const { code, stdout } = await run(["profile", "--json", "--today", "2026-08-08"]);
    expect(code).toBe(0);
    const result = parseResult(JSON.parse(stdout));
    const set = result.sets[0];
    expect(set).toBeDefined();
    if (!set) return;

    expect(set.profile.resident.tokens).toBe(expectedResident);
    expect(set.profile.resident.files).toBe(5); // style, mcp, CLAUDE, standards(import), MEMORY
    expect(set.profile.onDemand.tokens).toBe(expectedOnDemand);
    expect(set.profile.onDemand.files).toBe(3); // scoped, SKILL body, api
    expect(set.profile.dropped.tokens).toBe(droppedTokens);
    expect(set.profile.descriptions).toEqual({ tokens: descriptionTokens, count: 1 });

    const byPath = new Map(set.profile.entries.map((e) => [e.path, e]));
    expect(byPath.get("CLAUDE.md")?.tokens).toBe(claudeTokens);
    expect(byPath.get("CLAUDE.md")?.commentTokens).toBe(commentTokens);
    expect(byPath.get("docs/standards.md")?.importedBy).toBe("CLAUDE.md");
    expect(byPath.get("docs/standards.md")?.load).toBe("resident");
    expect(byPath.get(".claude/rules/scoped.md")?.load).toBe("on-demand"); // paths: frontmatter
    expect(byPath.get(".claude/rules/style.md")?.load).toBe("resident");
    expect(byPath.get(".claude/skills/deploy/SKILL.md")?.load).toBe("on-demand");
    expect(byPath.get(".claude/skills/deploy/SKILL.md")?.descriptionTokens).toBe(descriptionTokens);
    expect(byPath.get("MEMORY.md")?.droppedTokens).toBe(droppedTokens);
    expect(byPath.get(".mcp.json")?.kind).toBe("tool-defs");
  });

  it("renders the pinned profile text byte-for-byte", async () => {
    const { code, stdout } = await run(["profile", "--today", "2026-08-08"]);
    expect(code).toBe(0);
    expect(stdout).toBe(read("expected-profile.txt"));
  });

  it("profile never gates: exit 0 even though analyze finds the memory overflow", async () => {
    const analyzeRun = await run(["analyze", "--today", "2026-08-08"]);
    expect(analyzeRun.code).toBe(1); // memory.index-over-read-limit is enforced
    const profileRun = await run(["profile", "--today", "2026-08-08"]);
    expect(profileRun.code).toBe(0);
    expect(profileRun.stdout).not.toContain("FINDINGS");
  });
});
