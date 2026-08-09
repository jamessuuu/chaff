/**
 * Config discovery + loading (SPEC §3). `chaff.config.json` is canonical —
 * data, no executable code. `.mjs`/`.ts` are accepted via dynamic import
 * for `defineConfig()` ergonomics; whatever the module exports is treated
 * as untrusted data and Zod-parsed exactly like JSON (unknown keys
 * rejected).
 */
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { ChaffConfigSchema, type ChaffConfig } from "../core/config.js";
import { ChaffError } from "../core/errors.js";

export const CONFIG_BASENAMES = ["chaff.config.json", "chaff.config.mjs", "chaff.config.ts"];

async function fileExists(abs: string): Promise<boolean> {
  try {
    return (await stat(abs)).isFile();
  } catch {
    return false;
  }
}

/** First config file found in `cwd`, or null. Order: json → mjs → ts. */
export async function findConfig(cwd: string): Promise<string | null> {
  for (const name of CONFIG_BASENAMES) {
    const abs = path.join(cwd, name);
    if (await fileExists(abs)) return abs;
  }
  return null;
}

function zodIssueSummary(err: unknown): string {
  if (err instanceof Error) return err.message.split("\n").slice(0, 6).join(" ").trim();
  return "invalid config";
}

export interface LoadedConfig {
  config: ChaffConfig;
  /** Absolute path of the config file (its directory is the set root). */
  configPath: string;
}

export async function loadConfig(configPath: string): Promise<LoadedConfig> {
  const abs = path.resolve(configPath);
  if (!(await fileExists(abs))) {
    throw new ChaffError("CONFIG_INVALID", `config not found: ${configPath}`);
  }

  let raw: unknown;
  if (abs.endsWith(".json")) {
    let text: string;
    try {
      text = await readFile(abs, "utf8");
    } catch {
      throw new ChaffError("CONFIG_INVALID", `cannot read config: ${configPath}`);
    }
    try {
      raw = JSON.parse(text);
    } catch (err) {
      throw new ChaffError(
        "CONFIG_INVALID",
        `config is not valid JSON: ${configPath}: ${err instanceof Error ? err.message : "parse error"}`
      );
    }
  } else if (abs.endsWith(".mjs") || abs.endsWith(".ts")) {
    let mod: { default?: unknown };
    try {
      mod = (await import(pathToFileURL(abs).href)) as { default?: unknown };
    } catch (err) {
      throw new ChaffError(
        "CONFIG_INVALID",
        `cannot import config module: ${configPath}: ${err instanceof Error ? err.message.split("\n")[0] ?? "import failed" : "import failed"}` +
          (abs.endsWith(".ts")
            ? " (a .ts config needs a Node version with type stripping; chaff.config.json or .mjs always work)"
            : "")
      );
    }
    if (mod.default === undefined) {
      throw new ChaffError(
        "CONFIG_INVALID",
        `config module has no default export: ${configPath}. Add: export default defineConfig({...})`
      );
    }
    raw = mod.default;
  } else {
    throw new ChaffError(
      "CONFIG_INVALID",
      `unsupported config extension: ${configPath} (expected .json, .mjs, or .ts)`
    );
  }

  const parsed = ChaffConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ChaffError(
      "CONFIG_INVALID",
      `invalid config ${path.basename(abs)}: ${zodIssueSummary(parsed.error)}`
    );
  }
  return { config: parsed.data, configPath: abs };
}
