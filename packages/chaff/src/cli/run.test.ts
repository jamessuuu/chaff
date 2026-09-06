import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { runCli, type CliIo } from "./run.js";

const roots: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "chaff-cli-"));
  roots.push(root);
  return root;
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

interface Captured {
  io: CliIo;
  out: () => string;
  err: () => string;
}

function capture(cwd: string): Captured {
  let out = "";
  let err = "";
  return {
    io: {
      stdout: (chunk) => {
        out += chunk;
      },
      stderr: (chunk) => {
        err += chunk;
      },
      cwd,
    },
    out: () => out,
    err: () => err,
  };
}

describe("chaff analyze — exit codes (SPEC §7)", () => {
  it("exit 0: clean file", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "# rules\n\nbe brief\n", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "CLAUDE.md"], c.io);
    expect(code).toBe(0);
    expect(c.out()).toContain("FINDINGS (0) · clean");
  });

  it("exit 1: enforced finding at default --fail-on enforced", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "CLAUDE.md"], c.io);
    expect(code).toBe(1);
    expect(c.out()).toContain("import.broken-target");
  });

  it("exit 0 with --fail-on none even when findings exist", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "CLAUDE.md", "--fail-on", "none"], c.io);
    expect(code).toBe(0);
  });

  it("exit 2: declared entry missing or unreadable, no score printed", async () => {
    const root = await makeRoot();
    const c = capture(root);
    const code = await runCli(["analyze", "absent.md"], c.io);
    expect(code).toBe(2);
    expect(c.err()).toContain("chaff: error ENTRY_UNREADABLE");
    expect(c.out()).not.toContain("RESIDENT");
  });

  it("exit 4: usage error (unknown option)", async () => {
    const root = await makeRoot();
    const c = capture(root);
    const code = await runCli(["analyze", "CLAUDE.md", "--nope"], c.io);
    expect(code).toBe(4);
  });

  it("exit 4: config error (malformed --today)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "hello\n", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "CLAUDE.md", "--today", "not-a-date"], c.io);
    expect(code).toBe(4);
    expect(c.err()).toContain("chaff: error CONFIG_INVALID");
  });

  it("exit 0: --help", async () => {
    const root = await makeRoot();
    const c = capture(root);
    expect(await runCli(["--help"], c.io)).toBe(0);
  });
});

// Release-standard R6: the entry point must not throw a raw stack trace on a
// missing file, a malformed file, an empty file, a file far larger than
// expected, or a wrong-type argument — each must produce a stated error and
// a non-zero exit. The underlying behaviors are already unit-tested one
// layer down (node/loader.test.ts: SET_TOO_LARGE, directory-as-entry;
// node/config-loader.test.ts: malformed JSON) — these pin the SAME hostile
// inputs at the actual CLI entry point (runCli/main.ts), end to end, so a
// regression in the error-mapping glue itself (ChaffError code -> exit code
// -> printed message) is caught here even if the lower-level unit stays green.
const NO_RAW_STACK = /at\s+\S+\s+\(.*:\d+:\d+\)/;

describe("chaff analyze — hostile input at the CLI entry point (release standard R6)", () => {
  it("empty file (0 bytes): valid trivial input, exit 0 clean — not an error", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "empty.md"), "", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "empty.md"], c.io);
    expect(code).toBe(0);
    expect(c.out()).toContain("FINDINGS (0) · clean");
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });

  it("file far larger than expected (>5MB): SET_TOO_LARGE, exit 4, stated reason, no stack trace", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "huge.md"), `${"x".repeat(5 * 1024 * 1024 + 16)}\n`, "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "huge.md"], c.io);
    expect(code).toBe(4);
    expect(c.err()).toContain("chaff: error SET_TOO_LARGE");
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });

  it("malformed config file (invalid JSON): CONFIG_INVALID, exit 4, stated reason, no stack trace", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "chaff.config.json"), "{ this is not valid json ]]]", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze"], c.io);
    expect(code).toBe(4);
    expect(c.err()).toContain("chaff: error CONFIG_INVALID");
    expect(c.err()).toContain("not valid JSON");
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });

  it("empty config file (0 bytes): CONFIG_INVALID, exit 4, stated reason, no stack trace", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "chaff.config.json"), "", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze"], c.io);
    expect(code).toBe(4);
    expect(c.err()).toContain("chaff: error CONFIG_INVALID");
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });

  it("path is a directory, not a file: ENTRY_UNREADABLE, exit 2, stated reason, no stack trace", async () => {
    const root = await makeRoot();
    await mkdir(join(root, "adir"));
    const c = capture(root);
    const code = await runCli(["analyze", "adir"], c.io);
    expect(code).toBe(2);
    expect(c.err()).toContain("chaff: error ENTRY_UNREADABLE");
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });

  it("binary / non-UTF-8 garbage input: wrong-type-shaped content, no crash, no stack trace", async () => {
    const root = await makeRoot();
    const bytes = Buffer.from(Array.from({ length: 2000 }, (_, i) => (i * 37 + 11) % 256));
    await writeFile(join(root, "garbage.md"), bytes);
    const c = capture(root);
    const code = await runCli(["analyze", "garbage.md"], c.io);
    expect([0, 1]).toContain(code);
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });

  it("wrong-type argument (--budget-tokens not a number): CONFIG_INVALID, exit 4, stated reason", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "hello\n", "utf8");
    const c = capture(root);
    const code = await runCli(
      ["analyze", "CLAUDE.md", "--budget-tokens", "notanumber", "--model", "claude"],
      c.io
    );
    expect(code).toBe(4);
    expect(c.err()).toContain("chaff: error CONFIG_INVALID");
    expect(c.err()).toContain("--budget-tokens must be a positive integer");
    expect(c.err()).not.toMatch(NO_RAW_STACK);
  });
});

describe("chaff analyze --json — determinism (SPEC §11)", () => {
  const CONTENT_LF = "# rules\n\nsee @docs/missing.md for more\n";
  const CONTENT_CRLF_BOM = "﻿# rules\r\n\r\nsee @docs/missing.md for more\r\n";

  it("same normalized input ⇒ byte-identical --json output across CRLF/BOM variants", async () => {
    const rootA = await makeRoot();
    const rootB = await makeRoot();
    await writeFile(join(rootA, "CLAUDE.md"), CONTENT_LF, "utf8");
    await writeFile(join(rootB, "CLAUDE.md"), CONTENT_CRLF_BOM, "utf8");
    const a = capture(rootA);
    const b = capture(rootB);
    const argv = ["analyze", "CLAUDE.md", "--json", "--today", "2026-08-08"];
    expect(await runCli(argv, a.io)).toBe(1);
    expect(await runCli(argv, b.io)).toBe(1);
    expect(a.out()).toBe(b.out());
    expect(a.out().length).toBeGreaterThan(0);
  });

  it("two runs over the same input are byte-identical", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), CONTENT_LF, "utf8");
    const a = capture(root);
    const b = capture(root);
    const argv = ["analyze", "CLAUDE.md", "--json", "--today", "2026-08-08"];
    await runCli(argv, a.io);
    await runCli(argv, b.io);
    expect(a.out()).toBe(b.out());
  });

  it("emits schema-versioned JSON (formatVersion 1, tokenizer named)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), CONTENT_LF, "utf8");
    const c = capture(root);
    await runCli(["analyze", "CLAUDE.md", "--json", "--today", "2026-08-08"], c.io);
    const parsed = JSON.parse(c.out()) as { formatVersion: number; tokenizer: string };
    expect(parsed.formatVersion).toBe(1);
    expect(parsed.tokenizer).toBe("o200k_base");
  });
});

describe("chaff profile / init / set flags (M2)", () => {
  it("profile prints accounting only and never gates (exit 0 with findings present)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");
    const c = capture(root);
    const code = await runCli(["profile", "CLAUDE.md", "--today", "2026-08-08"], c.io);
    expect(code).toBe(0);
    expect(c.out()).toContain("RESIDENT");
    expect(c.out()).not.toContain("FINDINGS");
    expect(c.out()).not.toContain("CHAFF");
  });

  it("init discovers the SPEC §3 list and writes chaff.config.json; re-init is exit 4 unless --force", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "# root\n", "utf8");
    await mkdir(join(root, ".claude", "rules"), { recursive: true });
    await writeFile(join(root, ".claude", "rules", "style.md"), "rule\n", "utf8");
    await mkdir(join(root, ".git"), { recursive: true }); // bound the ancestor walk
    const c = capture(root);
    expect(await runCli(["init"], c.io)).toBe(0);
    expect(c.out()).toContain("chaff.config.json written");
    expect(c.out()).toContain("CLAUDE.md");
    const written = JSON.parse(await readFile(join(root, "chaff.config.json"), "utf8")) as {
      harness: string;
      sets: { session: { entries: { path: string }[] } };
    };
    expect(written.harness).toBe("claude-code");
    const paths = written.sets.session.entries.map((e) => e.path);
    expect(paths).toContain("CLAUDE.md");
    expect(paths).toContain(".claude/rules/**/*.md");

    const c2 = capture(root);
    expect(await runCli(["init"], c2.io)).toBe(4);
    expect(c2.err()).toContain("already exists");
    const c3 = capture(root);
    expect(await runCli(["init", "--force"], c3.io)).toBe(0);
  });

  it("the config init writes round-trips through analyze", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "# clean\n\nbe brief\n", "utf8");
    await mkdir(join(root, ".git"), { recursive: true });
    const c = capture(root);
    expect(await runCli(["init"], c.io)).toBe(0);
    const c2 = capture(root);
    expect(await runCli(["analyze", "--today", "2026-08-08"], c2.io)).toBe(0);
    expect(c2.out()).toContain("FINDINGS (0) · clean");
  });

  it("exit 4: budget asserted with no model named (Decision 5)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "hello\n", "utf8");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "budget": { "residentTokens": 100 }, "entries": [{ "path": "CLAUDE.md" }] } } }`,
      "utf8"
    );
    const c = capture(root);
    expect(await runCli(["analyze", "--today", "2026-08-08"], c.io)).toBe(4);
    expect(c.err()).toContain("BUDGET_MODEL_MISSING");
  });

  it("--ignore suppresses a rule; an unknown rule id is exit 4", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");
    const c = capture(root);
    expect(
      await runCli(
        ["analyze", "CLAUDE.md", "--ignore", "import.broken-target", "--today", "2026-08-08"],
        c.io
      )
    ).toBe(0);
    const c2 = capture(root);
    expect(
      await runCli(["analyze", "CLAUDE.md", "--ignore", "no.such-rule", "--today", "2026-08-08"], c2.io)
    ).toBe(4);
  });

  it("prints warnings for empty globs and notes for generic sets on stderr", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "prompt.md"), "p\n", "utf8");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "harness": "generic", "sets": { "s": { "entries": [{ "path": "prompt.md" }, { "path": "missing/*.md" }] } } }`,
      "utf8"
    );
    const c = capture(root);
    expect(await runCli(["analyze", "--today", "2026-08-08"], c.io)).toBe(0);
    expect(c.err()).toContain("chaff: warning: glob matched no files: missing/*.md");
    expect(c.err()).toContain("chaff: note: prompt.md: generic harness");
  });
});

describe("chaff explain / ci / --fix / reporters (M3)", () => {
  it("explain renders claim, tier, evidence, and fix from the registry", async () => {
    const root = await makeRoot();
    const c = capture(root);
    expect(await runCli(["explain", "import.broken-target"], c.io)).toBe(0);
    expect(c.out()).toContain("import.broken-target · enforced · structural · high");
    expect(c.out()).toContain("CLAIM");
    expect(c.out()).toContain("RATIONALE");
    expect(c.out()).toContain("FIX");
  });

  it("explain is honest about planned measured rules (heuristic until the eval lands)", async () => {
    const root = await makeRoot();
    const c = capture(root);
    expect(await runCli(["explain", "contradiction.superseded-instruction"], c.io)).toBe(0);
    expect(c.out()).toContain("· heuristic · unmeasured ·");
    expect(c.out()).toContain("planned measured rule");
    expect(c.out()).toContain("reports nothing and gates nothing");
  });

  it("explain with an unknown rule id is exit 4 and lists known ids", async () => {
    const root = await makeRoot();
    const c = capture(root);
    expect(await runCli(["explain", "no.such-rule"], c.io)).toBe(4);
    expect(c.err()).toContain("Known rules:");
  });

  it("--reporter github emits annotations; heuristics labeled in every line", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md — pinned 2.1.220\n", "utf8");
    const c = capture(root);
    const code = await runCli(
      ["analyze", "CLAUDE.md", "--reporter", "github", "--today", "2026-08-08"],
      c.io
    );
    expect(code).toBe(1);
    expect(c.out()).toContain("::error file=CLAUDE.md");
    expect(c.out()).toContain("::notice file=CLAUDE.md");
    expect(c.out()).toContain("[heuristic · unmeasured]");
  });

  it("ci is the github+enforced alias and reads the config", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "entries": [{ "path": "CLAUDE.md" }] } }, "today": "2026-08-08" }`,
      "utf8"
    );
    const c = capture(root);
    expect(await runCli(["ci"], c.io)).toBe(1);
    expect(c.out()).toContain("::error file=CLAUDE.md");
  });

  it("ci accepts --config, --set, and --fail-on (SPEC §5 Action contract)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "see @docs/missing.md\n", "utf8");
    await writeFile(
      join(root, "custom.config.json"),
      `{ "sets": { "named": { "entries": [{ "path": "CLAUDE.md" }] } }, "today": "2026-08-08" }`,
      "utf8"
    );
    // --fail-on none overrides the hardcoded default and must exit 0 even
    // though the set has an enforced finding.
    const c = capture(root);
    expect(
      await runCli(
        ["ci", "--config", "custom.config.json", "--set", "named", "--fail-on", "none"],
        c.io
      )
    ).toBe(0);
    expect(c.out()).toContain("::error file=CLAUDE.md");

    // an unknown --set is a usage error, proving the flag actually reached the loader.
    const c2 = capture(root);
    expect(
      await runCli(["ci", "--config", "custom.config.json", "--set", "no-such-set"], c2.io)
    ).toBe(4);
  });

  it("--fix applies mechanical fixes, re-analyzes, and exits on the post-fix state", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "# T\n\n@docs/gone.md\n\nkeep\n", "utf8");
    const c = capture(root);
    const code = await runCli(["analyze", "CLAUDE.md", "--fix", "--today", "2026-08-08"], c.io);
    expect(code).toBe(0); // the only finding was fixed
    expect(c.err()).toContain("chaff: fixed 1 finding(s) in 1 file(s)");
    expect(c.out()).toContain("FINDINGS (0) · clean");
    expect(await readFile(join(root, "CLAUDE.md"), "utf8")).toBe("# T\n\n\nkeep\n");
  });

  it("exit 3: budget exceeded is distinct from exit 1 (SPEC §7)", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "a healthy amount of doctrine lives here\n", "utf8");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "model": "claude-opus-5", "budget": { "residentTokens": 2 }, "entries": [{ "path": "CLAUDE.md" }] } } }`,
      "utf8"
    );
    const c = capture(root);
    expect(await runCli(["analyze", "--today", "2026-08-08"], c.io)).toBe(3);
    expect(c.out()).toContain("budget.resident-exceeded");
  });

  it("budget within limit stays exit 0", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "CLAUDE.md"), "short\n", "utf8");
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "model": "claude-opus-5", "budget": { "residentTokens": 500 }, "entries": [{ "path": "CLAUDE.md" }] } } }`,
      "utf8"
    );
    const c = capture(root);
    expect(await runCli(["analyze", "--today", "2026-08-08"], c.io)).toBe(0);
  });
});
