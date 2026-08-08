/**
 * Isomorphism eval (SPEC §11 / M6 acceptance criterion, §12): the browser
 * build and the Node build must produce byte-identical Result JSON. This is
 * load-bearing — `/analyze` runs the exact same core in a Web Worker, so the
 * demo is a product surface, not a toy, and this eval is what lets the site
 * claim that honestly.
 *
 * What differs between the two builds is entirely CONTENT MATERIALIZATION:
 * `src/node/loader.ts` reads from the real filesystem; `chaff/browser`'s
 * `buildBrowserContextSet` reads from an in-memory file map (what a dropped
 * folder / pasted paste gives the Worker). `analyze()` itself is the exact
 * same function either way (both entry points re-export the same core), so
 * this eval's real job is proving the two MATERIALIZERS agree byte-for-byte
 * on every corpus fixture — not proving analyze() equals itself.
 *
 * Two corpora, matching the two `/analyze` input modes (SPEC §10):
 *  - CONFIG-DRIVEN sets (every `evals/clean/*` false-positive fixture, plus
 *    a representative slice of `evals/cases/*`): the "drop a folder"
 *    equivalence. The node ContextSet is built via `loadSets` from the
 *    fixture's real `chaff.config.json`; the browser equivalent is built by
 *    reading the SAME materialized entries' raw bytes off disk into an
 *    in-memory map. External imports are out of scope for this corpus (a
 *    browser drop cannot read outside what was dropped — a real capability
 *    difference, not a materialization bug — so no selected fixture uses one).
 *  - SINGLE-FILE sets (no config, no imports): the "paste" equivalence,
 *    matching `loadFileSet`'s single-root semantics exactly.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { analyzeSets, toCanonicalJson, type ContextSet, type EntryKind, type LoadClass } from "chaff";
import { buildBrowserContextSet, type BrowserFile } from "chaff/browser";
import { loadFileSet, loadSets } from "chaff";

const evalsDir = fileURLToPath(new URL(".", import.meta.url));
const TODAY = "2026-08-08";

/**
 * Re-read every entry of a node-materialized ContextSet as raw disk bytes —
 * what a browser drop would read via File.text(). `declaredHints` carries
 * the kind/load OVERRIDES a fixture's chaff.config.json declared for a
 * path — materialize() does not preserve whether a computed kind/load was
 * inferred or declared, so cases that use config overrides (generic-declared)
 * pass their original declarations back in here for a fair comparison.
 */
function browserFilesFor(
  set: ContextSet,
  declaredHints: ReadonlyMap<string, { kind?: EntryKind; load?: LoadClass }> = new Map()
): BrowserFile[] {
  return set.entries.map((e) => {
    const hint = declaredHints.get(e.path);
    return {
      path: e.path,
      text: readFileSync(join(set.root, e.path), "utf8"),
      ...(hint?.kind !== undefined ? { kind: hint.kind } : {}),
      ...(hint?.load !== undefined ? { load: hint.load } : {}),
    };
  });
}

/** Build the browser-loader equivalent of a node ContextSet and assert byte-identical analyze() output. */
function assertIsomorphic(
  nodeSets: readonly ContextSet[],
  declaredHints: ReadonlyMap<string, { kind?: EntryKind; load?: LoadClass }> = new Map()
): void {
  const browserSets = nodeSets.map((nodeSet) => {
    const browserSet = buildBrowserContextSet(browserFilesFor(nodeSet, declaredHints), {
      harness: nodeSet.harness,
    });
    // id/model/budget are echoed straight from config either way — not
    // something either loader computes — so carry them across explicitly
    // to isolate the comparison to entry materialization fidelity.
    browserSet.id = nodeSet.id;
    if (nodeSet.model !== undefined) browserSet.model = nodeSet.model;
    if (nodeSet.budget !== undefined) browserSet.budget = nodeSet.budget;
    return browserSet;
  });

  const nodeJson = toCanonicalJson(analyzeSets(nodeSets, { today: TODAY }));
  const browserJson = toCanonicalJson(analyzeSets(browserSets, { today: TODAY }));
  expect(browserJson).toBe(nodeJson);
}

const CONFIG_DRIVEN_CLEAN = [
  "agents-md",
  "anthropic-tools",
  "mcp-tools",
  "memory",
  "monorepo",
  "openai-tools",
  "rules-dir",
  "skill",
  "small-claude-md",
  "subagent",
];

const CONFIG_DRIVEN_CASES = [
  "budget-exceeded",
  "budget-within-neg",
  "dup-cross",
  "dup-cross-neg",
  "generic-declared",
  "multi-set",
  "rule-md-paths-neg",
  "subagent-desc",
];

/** [case dir, entry file name] — no config, no imports, no external targets. */
const SINGLE_FILE_CASES: [string, string][] = [
  ["stale-version", "CLAUDE.md"],
  ["narrative", "CLAUDE.md"],
  ["enum-mismatch", "CLAUDE.md"],
  ["clean", "CLAUDE.md"], // has an in-root @import (docs/standards.md) — exercises import resolution
  ["tool-drift-forward", "tools.json"], // tool-defs, not markdown
];

describe("isomorphism (SPEC §11/§12: browser build == Node build, byte-identical)", () => {
  it("covers a real corpus (config-driven + single-file), not a token case", () => {
    expect(CONFIG_DRIVEN_CLEAN.length + CONFIG_DRIVEN_CASES.length + SINGLE_FILE_CASES.length).toBeGreaterThanOrEqual(
      20
    );
  });

  for (const name of CONFIG_DRIVEN_CLEAN) {
    it(`clean/${name}: folder-drop equivalence`, async () => {
      const cwd = join(evalsDir, "clean", name);
      const { sets } = await loadSets({ cwd });
      assertIsomorphic(sets);
    });
  }

  // generic-declared explicitly overrides kind/load per entry in its
  // config (SPEC §3 EntryDecl) — materialize() does not preserve whether a
  // computed kind/load was declared or inferred, so this fixture's known
  // declarations are passed back in as hints for a fair comparison.
  const CONFIG_DRIVEN_HINTS: Record<string, ReadonlyMap<string, { kind?: EntryKind; load?: LoadClass }>> = {
    "generic-declared": new Map([
      ["prompt.md", { kind: "system-prompt", load: "resident" }],
      ["extra.md", { load: "on-demand" }],
    ]),
  };

  for (const name of CONFIG_DRIVEN_CASES) {
    it(`cases/${name}: folder-drop equivalence`, async () => {
      const cwd = join(evalsDir, "cases", name);
      const { sets } = await loadSets({ cwd });
      assertIsomorphic(sets, CONFIG_DRIVEN_HINTS[name]);
    });
  }

  for (const [name, file] of SINGLE_FILE_CASES) {
    it(`cases/${name}: paste equivalence (single file)`, async () => {
      const cwd = join(evalsDir, "cases", name);
      const set = await loadFileSet(file, { cwd });
      assertIsomorphic([set]);
    });
  }
});
