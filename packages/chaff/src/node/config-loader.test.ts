import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { findConfig, loadConfig } from "./config-loader.js";

const roots: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "chaff-config-"));
  roots.push(root);
  return root;
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

const VALID = `{ "sets": { "session": { "entries": [{ "path": "CLAUDE.md" }] } } }`;

describe("config loading (SPEC §3)", () => {
  it("loads and Zod-parses chaff.config.json", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "chaff.config.json"), VALID);
    const { config } = await loadConfig(join(root, "chaff.config.json"));
    expect(config.harness).toBe("claude-code");
    expect(Object.keys(config.sets)).toEqual(["session"]);
  });

  it("findConfig prefers json over mjs", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "chaff.config.mjs"), "export default {}");
    await writeFile(join(root, "chaff.config.json"), VALID);
    expect(await findConfig(root)).toBe(join(root, "chaff.config.json"));
  });

  it("accepts a .mjs config via dynamic import + defineConfig, still Zod-parsed", async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, "chaff.config.mjs"),
      `const defineConfig = (c) => c;
export default defineConfig({ harness: "generic", sets: { s: { entries: [{ path: "a.md", load: "resident" }] } } });`
    );
    const { config } = await loadConfig(join(root, "chaff.config.mjs"));
    expect(config.harness).toBe("generic");
  });

  it("CONFIG_INVALID: unknown keys are rejected (no silent typos)", async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, "chaff.config.json"),
      `{ "sets": { "s": { "entries": [{ "path": "a.md" }] } }, "failsOn": "all" }`
    );
    await expect(loadConfig(join(root, "chaff.config.json"))).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
  });

  it("CONFIG_INVALID: malformed JSON", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "chaff.config.json"), "{ nope");
    await expect(loadConfig(join(root, "chaff.config.json"))).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
  });

  it("CONFIG_INVALID: .mjs config without a default export", async () => {
    const root = await makeRoot();
    await writeFile(join(root, "chaff.config.mjs"), "export const config = {};");
    await expect(loadConfig(join(root, "chaff.config.mjs"))).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
  });

  it("CONFIG_INVALID: missing config path", async () => {
    const root = await makeRoot();
    await expect(loadConfig(join(root, "chaff.config.json"))).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
  });
});
