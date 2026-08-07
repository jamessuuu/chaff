/**
 * CLI wiring (SPEC §5/§7). This module is testable: `runCli` takes argv and
 * an IO sink and RETURNS the exit code — src/cli/main.ts is the only place
 * that calls process.exit.
 *
 * Exit codes (§7): 0 clean · 1 findings at/above --fail-on · 2 input/parse
 * failure · 3 budget exceeded (lands at M4) · 4 usage/config error ·
 * 5 internal. Errors print as `chaff: error <CODE> — <msg>`, never a stack
 * trace (§12.5).
 */
import { Command, CommanderError, Option } from "commander";

import { analyze } from "../core/analyze.js";
import { ChaffError } from "../core/errors.js";
import { toCanonicalJson } from "../core/report/json.js";
import { formatText } from "../core/report/text.js";
import type { Result } from "../core/result.js";
import { CHAFF_VERSION } from "../core/version.js";
import { loadFileSet } from "../node/loader.js";

export interface CliIo {
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  cwd: string;
}

type FailOn = "none" | "enforced" | "all";

interface AnalyzeCliOptions {
  json?: boolean;
  failOn: FailOn;
  today?: string;
}

export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  let exitCode = 0;

  const program = new Command();
  program
    .name("chaff")
    .description(
      "Deterministic static analysis for agent context files — no LLM, no network."
    )
    .version(CHAFF_VERSION)
    .exitOverride()
    .configureOutput({ writeOut: io.stdout, writeErr: io.stderr });

  program
    .command("analyze")
    .description("profile + findings for a context file (config-driven sets land at M2)")
    .argument("<path>", "context file to analyze (e.g. CLAUDE.md)")
    .option("--json", "emit the schema-versioned Result JSON instead of text")
    .addOption(
      new Option("--fail-on <level>", "which findings fail the run (exit 1)")
        .choices(["none", "enforced", "all"])
        .default("enforced")
    )
    .option(
      "--today <date>",
      "pin date-relative behavior + analyzedAt (YYYY-MM-DD) for reproducible output"
    )
    .action(async (inputPath: string, options: AnalyzeCliOptions) => {
      const set = await loadFileSet(inputPath, { cwd: io.cwd });
      const result = analyze(set, options.today !== undefined ? { today: options.today } : {});
      io.stdout(options.json === true ? toCanonicalJson(result) : formatText(result));
      exitCode = gate(result, options.failOn);
    });

  try {
    await program.parseAsync([...argv], { from: "user" });
    return exitCode;
  } catch (err) {
    if (err instanceof CommanderError) {
      // --help / --version end with exitCode 0; usage errors are exit 4.
      return err.exitCode === 0 ? 0 : 4;
    }
    if (err instanceof ChaffError) {
      io.stderr(`chaff: error ${err.code} — ${err.message}\n`);
      switch (err.code) {
        case "ENTRY_UNREADABLE":
          return 2;
        case "CONFIG_INVALID":
          return 4;
        default:
          return 5;
      }
    }
    io.stderr("chaff: error INTERNAL — unexpected failure (exit 5)\n");
    return 5;
  }
}

function gate(result: Result, failOn: FailOn): number {
  if (failOn === "none") return 0;
  const findings = result.sets.flatMap((s) => s.findings);
  const failing =
    failOn === "all" ? findings.length > 0 : findings.some((f) => f.tier === "enforced");
  return failing ? 1 : 0;
}
