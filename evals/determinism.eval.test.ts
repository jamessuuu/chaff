/**
 * Determinism eval (SPEC §11 / §9): CRLF/LF, BOM, entry-order shuffle, and
 * Windows/POSIX path separators must all produce byte-identical canonical
 * Result JSON with --today pinned — identical findings AND identical byte
 * offsets, because analysis runs over normalized text.
 *
 * The base output is additionally pinned against a committed
 * expected-result.json, so CI on Linux and a dev machine on Windows must
 * agree byte-for-byte across operating systems, not just across variants.
 */
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import { runCli } from "chaff";

const baseDir = fileURLToPath(new URL("./determinism-base", import.meta.url));
const tempRoots: string[] = [];

afterAll(() => {
  for (const r of tempRoots) rmSync(r, { recursive: true, force: true });
});

function makeVariant(mutate: (root: string) => void): string {
  const root = mkdtempSync(join(tmpdir(), "chaff-det-"));
  tempRoots.push(root);
  cpSync(baseDir, root, { recursive: true });
  mutate(root);
  return root;
}

function allFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...allFiles(p));
    else out.push(p);
  }
  return out;
}

async function analyzeJson(cwd: string): Promise<string> {
  let stdout = "";
  let stderr = "";
  const code = await runCli(["analyze", "--json", "--today", "2026-08-08"], {
    stdout: (chunk) => {
      stdout += chunk;
    },
    stderr: (chunk) => {
      stderr += chunk;
    },
    cwd,
  });
  expect(stderr).toBe("");
  expect(code).toBe(1); // the broken import is enforced
  return stdout;
}

describe("determinism (SPEC §11: byte-identical canonical Result)", () => {
  it("CRLF/BOM, entry-order shuffle, and path-separator variants are byte-identical", async () => {
    const verbatim = makeVariant(() => undefined);

    const crlfBom = makeVariant((root) => {
      for (const file of allFiles(root)) {
        if (!file.endsWith(".md")) continue;
        const text = readFileSync(file, "utf8");
        writeFileSync(file, `\uFEFF${text.replace(/\n/g, "\r\n")}`, "utf8");
      }
    });

    const shuffled = makeVariant((root) => {
      const configPath = join(root, "chaff.config.json");
      const config = JSON.parse(readFileSync(configPath, "utf8")) as {
        sets: { session: { entries: unknown[] } };
      };
      config.sets.session.entries.reverse();
      writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    });

    const backslashes = makeVariant((root) => {
      const configPath = join(root, "chaff.config.json");
      const config = JSON.parse(readFileSync(configPath, "utf8")) as {
        sets: { session: { entries: { path: string }[] } };
      };
      for (const e of config.sets.session.entries) {
        e.path = e.path.replaceAll("/", "\\");
      }
      writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    });

    const baseline = await analyzeJson(verbatim);
    expect(await analyzeJson(crlfBom)).toBe(baseline);
    expect(await analyzeJson(shuffled)).toBe(baseline);
    expect(await analyzeJson(backslashes)).toBe(baseline);
  });

  it("matches the committed cross-OS pin byte-for-byte", async () => {
    const verbatim = makeVariant(() => undefined);
    const expected = readFileSync(join(baseDir, "..", "determinism-expected.json"), "utf8")
      // The pin is committed with LF; git or editors must not have mangled it.
      .replace(/\r\n/g, "\n");
    expect(await analyzeJson(verbatim)).toBe(expected);
  });
});
