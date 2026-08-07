/* global TextEncoder, TextDecoder */
// Golden-case expectation generator (dev tool, not CI).
// Usage: node scripts/gen-golden.mjs <caseDir> [inputFile] [--cwd <subdir>]
//
// Runs `analyze --json --today 2026-08-08` on the case, prints each finding
// with the exact text its span covers (REVIEW THIS — the excerpt is the
// point), and writes expected.json in the harness shape. Numbers become
// regression pins only after the excerpts have been eyeballed.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { register } from "tsx/esm/api";
register();
const { runCli } = await import("../packages/chaff/src/index.js");

const args = process.argv.slice(2);
const cwdIdx = args.indexOf("--cwd");
const cwdSub = cwdIdx === -1 ? null : args[cwdIdx + 1];
if (cwdIdx !== -1) args.splice(cwdIdx, 2);
const [caseDir, input] = args;

const dir = resolve(caseDir);
const runCwd = cwdSub ? join(dir, cwdSub) : dir;

let stdout = "";
let stderr = "";
const argv = ["analyze", "--json", "--today", "2026-08-08"];
if (input) argv.splice(1, 0, input);
const exitCode = await runCli(argv, {
  stdout: (c) => (stdout += c),
  stderr: (c) => (stderr += c),
  cwd: runCwd,
});
if (stderr) console.error(`[stderr] ${stderr.trim()}`);
const result = JSON.parse(stdout);

const findings = [];
let resident = 0;
let dropped = 0;
for (const set of result.sets) {
  resident += set.profile.resident.tokens;
  dropped += set.profile.dropped.tokens;
  for (const f of set.findings) {
    findings.push({ ruleId: f.ruleId, tier: f.tier, evidence: f.evidence, file: f.file, span: f.span });
    // Print the excerpt the span covers, for human review.
    let excerpt = "(file outside case dir)";
    try {
      const text = readFileSync(join(runCwd, f.file), "utf8")
        .replace(/^\uFEFF/, "")
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n");
      const enc = new TextEncoder();
      const bytes = enc.encode(text);
      excerpt = new TextDecoder().decode(bytes.slice(f.span.byteStart, f.span.byteEnd));
      if (excerpt.length > 120) excerpt = `${excerpt.slice(0, 100)} … [${excerpt.length} chars]`;
    } catch {
      /* keep placeholder */
    }
    console.log(
      `  ${f.ruleId} [${f.tier}] ${f.file}:${f.span.startLine}:${f.span.startCol} >>>${JSON.stringify(excerpt)}<<<`
    );
  }
  for (const n of set.notAnalyzed) console.log(`  notAnalyzed: ${n.path} — ${n.reason}`);
}

const expected = {
  ...(input ? { input } : {}),
  ...(cwdSub ? { cwd: cwdSub } : {}),
  exitCode,
  findings,
  profile: { residentTokens: resident, droppedTokens: dropped },
};
writeFileSync(join(dir, "expected.json"), `${JSON.stringify(expected, null, 2)}\n`);
console.log(`${caseDir}: exit ${exitCode}, ${findings.length} finding(s) → expected.json`);
