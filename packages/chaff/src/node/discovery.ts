/**
 * `chaff init` discovery (SPEC §3): writes chaff.config.json from the
 * documented discovery list — CLAUDE.md, `.claude/CLAUDE.md`,
 * CLAUDE.local.md, ancestor CLAUDE.md files (walk bounded to the git
 * root), the `.claude` rules / skills / agents trees, AGENTS.md,
 * `.mcp.json`, and the user CLAUDE.md when --user.
 *
 * The written config is data the loader will re-validate; init never
 * guesses load classes — classification happens at analyze time from the
 * harness table.
 */
import { stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import type { ChaffConfigInput, EntryDecl } from "../core/config.js";
import { ChaffError } from "../core/errors.js";
import { expandGlob } from "./glob.js";

async function isFile(abs: string): Promise<boolean> {
  try {
    return (await stat(abs)).isFile();
  } catch {
    return false;
  }
}

async function isDir(abs: string): Promise<boolean> {
  try {
    return (await stat(abs)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Ancestor walk, documented and bounded to the git root (SPEC §3): visits
 * each parent directory of `cwd` up to and including the first one that
 * contains `.git`; stops at the filesystem root otherwise.
 */
export async function findAncestorMemoryFiles(cwd: string): Promise<string[]> {
  const found: string[] = [];
  let dir = path.dirname(cwd);
  let hops = 1;
  for (;;) {
    for (const name of ["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md"]) {
      if (await isFile(path.join(dir, name))) {
        found.push(`${"../".repeat(hops)}${name}`);
      }
    }
    const atGitRoot = await isDir(path.join(dir, ".git"));
    const parent = path.dirname(dir);
    if (atGitRoot || parent === dir) break;
    dir = parent;
    hops += 1;
  }
  return found;
}

export interface DiscoveryResult {
  entries: EntryDecl[];
  /** Human-readable summary lines, one per discovered item. */
  found: string[];
}

export async function discoverEntries(
  cwd: string,
  opts: { user?: boolean } = {}
): Promise<DiscoveryResult> {
  const entries: EntryDecl[] = [];
  const found: string[] = [];
  const add = (decl: EntryDecl, label: string): void => {
    entries.push(decl);
    found.push(label);
  };

  for (const name of ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md", "AGENTS.md"]) {
    if (await isFile(path.join(cwd, name))) add({ path: name }, name);
  }

  // The ancestor walk only runs when cwd is not itself the git root —
  // bounded to the git root by construction.
  if (!(await isDir(path.join(cwd, ".git")))) {
    for (const rel of await findAncestorMemoryFiles(cwd)) {
      add({ path: rel }, `${rel} (ancestor)`);
    }
  }

  const globs: { pattern: string; label: string }[] = [
    { pattern: ".claude/rules/**/*.md", label: ".claude/rules/**" },
    { pattern: ".claude/skills/*/SKILL.md", label: ".claude/skills/*/SKILL.md" },
    { pattern: ".claude/agents/*.md", label: ".claude/agents/*.md" },
  ];
  for (const g of globs) {
    const matches = await expandGlob(cwd, g.pattern);
    if (matches.length > 0) {
      add({ path: g.pattern }, `${g.label} (${String(matches.length)} file${matches.length === 1 ? "" : "s"})`);
    }
  }

  if (await isFile(path.join(cwd, ".mcp.json"))) {
    add({ path: ".mcp.json", kind: "tool-defs" }, ".mcp.json (tool-defs)");
  }

  if (opts.user === true && (await isFile(path.join(homedir(), ".claude", "CLAUDE.md")))) {
    add({ path: "~/.claude/CLAUDE.md" }, "~/.claude/CLAUDE.md (user)");
  }

  return { entries, found };
}

export interface InitResult {
  configPath: string;
  found: string[];
}

export async function initConfig(
  cwd: string,
  opts: { user?: boolean; force?: boolean } = {}
): Promise<InitResult> {
  const configPath = path.join(cwd, "chaff.config.json");
  if (!(opts.force ?? false) && (await isFile(configPath))) {
    throw new ChaffError(
      "CONFIG_INVALID",
      "chaff.config.json already exists — edit it, or re-run with --force to overwrite"
    );
  }

  const { entries, found } = await discoverEntries(cwd, opts);
  if (entries.length === 0) {
    throw new ChaffError(
      "CONFIG_INVALID",
      "nothing to discover here — no CLAUDE.md, AGENTS.md, .claude/, or .mcp.json found"
    );
  }

  const config: ChaffConfigInput = {
    harness: "claude-code",
    sets: { session: { entries } },
    failOn: "enforced",
    today: "auto",
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return { configPath, found };
}
