/**
 * CLI wiring (SPEC §5/§7). This module is testable: `runCli` takes argv and
 * an IO sink and RETURNS the exit code — src/cli/main.ts is the only place
 * that calls process.exit.
 *
 * Exit codes (§7): 0 clean · 1 findings at/above --fail-on · 2 input/parse
 * failure · 3 budget exceeded · 4 usage/config error · 5 internal. Errors
 * print as `chaff: error <CODE> — <msg>`, never a stack trace (§12.5).
 */
import { Command, CommanderError, Option } from "commander";

import { analyzeSets, type AnalyzeOptions } from "../core/analyze.js";
import type { FailOn } from "../core/config.js";
import { ChaffError } from "../core/errors.js";
import { toCanonicalJson } from "../core/report/json.js";
import { formatProfile, formatText } from "../core/report/text.js";
import type { Result } from "../core/result.js";
import { getRuleOrNull } from "../core/rules/registry.js";
import { CHAFF_VERSION } from "../core/version.js";
import { initConfig } from "../node/discovery.js";
import { loadSets, type LoadSetOptions } from "../node/loader.js";

export interface CliIo {
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  cwd: string;
}

interface SharedCliOptions {
  config?: string;
  set?: string;
  harness?: "claude-code" | "generic";
  fromInstructionsLog?: string;
  model?: string;
  budgetTokens?: string;
  today?: string;
  json?: boolean;
}

interface AnalyzeCliOptions extends SharedCliOptions {
  failOn?: FailOn;
  only?: string;
  ignore?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function systemToday(): string {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parseRuleList(flag: string, value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const ids = value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const id of ids) {
    if (getRuleOrNull(id) === null) {
      throw new ChaffError(
        "CONFIG_INVALID",
        `${flag}: unknown rule id "${id}" — run \`chaff explain\` with a valid id, or see the rules catalog`
      );
    }
  }
  return ids;
}

function parseBudget(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new ChaffError("CONFIG_INVALID", `--budget-tokens must be a positive integer, got: ${value}`);
  }
  return n;
}

function loaderOptions(io: CliIo, options: SharedCliOptions, paths: string[]): LoadSetOptions {
  const budget = parseBudget(options.budgetTokens);
  return {
    cwd: io.cwd,
    ...(paths.length > 0 ? { paths } : {}),
    ...(options.config !== undefined ? { config: options.config } : {}),
    ...(options.set !== undefined ? { set: options.set } : {}),
    ...(options.harness !== undefined ? { harness: options.harness } : {}),
    ...(options.fromInstructionsLog !== undefined
      ? { fromInstructionsLog: options.fromInstructionsLog }
      : {}),
    ...(options.model !== undefined ? { model: options.model } : {}),
    ...(budget !== undefined ? { budgetTokens: budget } : {}),
    onWarn: (msg) => {
      io.stderr(`chaff: warning — ${msg}\n`);
    },
    onNote: (msg) => {
      io.stderr(`chaff: note — ${msg}\n`);
    },
  };
}

/**
 * Resolve the pinned date (SPEC §9): CLI flag > config `today` (unless
 * "auto") > system date, printed so a date-relative finding is always
 * attributable to the date it was computed against.
 */
function resolveToday(
  io: CliIo,
  flag: string | undefined,
  configToday: string | undefined
): string {
  if (flag !== undefined) {
    if (!ISO_DATE.test(flag)) {
      throw new ChaffError("CONFIG_INVALID", `--today must be an ISO date (YYYY-MM-DD), got: ${flag}`);
    }
    return flag;
  }
  if (configToday !== undefined && configToday !== "auto") return configToday;
  const today = systemToday();
  io.stderr(`chaff: note — date-relative rules use the system date ${today} (pass --today to pin)\n`);
  return today;
}

function addSharedOptions(cmd: Command): Command {
  return cmd
    .option("--config <path>", "config file (default: chaff.config.{json,mjs,ts} in cwd)")
    .option("--set <id>", "analyze only this set from the config")
    .addOption(
      new Option("--harness <name>", "load-classification profile").choices([
        "claude-code",
        "generic",
      ])
    )
    .option(
      "--from-instructions-log <file>",
      "build the set from a Claude Code InstructionsLoaded hook log (Decision 4)"
    )
    .option("--model <name>", "model the set targets (required for budget assertions)")
    .option("--budget-tokens <n>", "resident-token budget for every loaded set")
    .option(
      "--today <date>",
      "pin date-relative behavior + analyzedAt (YYYY-MM-DD) for reproducible output"
    )
    .option("--json", "emit the schema-versioned Result JSON instead of text");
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

  addSharedOptions(
    program
      .command("analyze")
      .description("profile + findings + score for the configured sets (or explicit paths)")
      .argument("[paths...]", "context files — override the config sets")
  )
    .addOption(
      new Option("--fail-on <level>", "which findings fail the run (exit 1)").choices([
        "none",
        "enforced",
        "enforced:high",
        "all",
      ])
    )
    .option("--only <ruleIds>", "run only these rule ids (comma-separated)")
    .option("--ignore <ruleIds>", "suppress these rule ids (comma-separated)")
    .action(async (paths: string[], options: AnalyzeCliOptions) => {
      const { sets, config } = await loadSets(loaderOptions(io, options, paths));
      const today = resolveToday(io, options.today, config?.today);
      const ignore = [
        ...(config?.ignore ?? []),
        ...(parseRuleList("--ignore", options.ignore) ?? []),
      ];
      const only = parseRuleList("--only", options.only);
      const analyzeOpts: AnalyzeOptions = {
        today,
        ...(only !== undefined ? { only } : {}),
        ...(ignore.length > 0 ? { ignore } : {}),
      };
      const result = analyzeSets(sets, analyzeOpts);
      io.stdout(options.json === true ? toCanonicalJson(result) : formatText(result));
      const failOn: FailOn = options.failOn ?? config?.failOn ?? "enforced";
      exitCode = gate(result, failOn);
    });

  addSharedOptions(
    program
      .command("profile")
      .description("resident/on-demand accounting only — no findings, no gate")
      .argument("[paths...]", "context files — override the config sets")
  ).action(async (paths: string[], options: SharedCliOptions) => {
    const { sets, config } = await loadSets(loaderOptions(io, options, paths));
    const today = resolveTodayQuiet(options.today, config?.today);
    const result = analyzeSets(sets, { ...(today !== undefined ? { today } : {}) });
    io.stdout(options.json === true ? toCanonicalJson(result) : formatProfile(result));
    exitCode = 0;
  });

  program
    .command("init")
    .description("write chaff.config.json by discovery (SPEC §3 list, bounded to the git root)")
    .option("--user", "include ~/.claude/CLAUDE.md")
    .option("--force", "overwrite an existing chaff.config.json")
    .action(async (options: { user?: boolean; force?: boolean }) => {
      const { found } = await initConfig(io.cwd, {
        ...(options.user !== undefined ? { user: options.user } : {}),
        ...(options.force !== undefined ? { force: options.force } : {}),
      });
      io.stdout(`chaff.config.json written · ${String(found.length)} discovered:\n`);
      for (const f of found) io.stdout(`  ${f}\n`);
      exitCode = 0;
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
        case "SET_TOO_LARGE":
        case "BUDGET_MODEL_MISSING":
          return 4;
        default:
          return 5;
      }
    }
    io.stderr("chaff: error INTERNAL — unexpected failure (exit 5)\n");
    return 5;
  }
}

/** `chaff profile` runs no date-relative rules — resolve without the note. */
function resolveTodayQuiet(
  flag: string | undefined,
  configToday: string | undefined
): string | undefined {
  if (flag !== undefined) {
    if (!ISO_DATE.test(flag)) {
      throw new ChaffError("CONFIG_INVALID", `--today must be an ISO date (YYYY-MM-DD), got: ${flag}`);
    }
    return flag;
  }
  if (configToday !== undefined && configToday !== "auto") return configToday;
  return undefined;
}

function gate(result: Result, failOn: FailOn): number {
  const findings = result.sets.flatMap((s) => s.findings);
  // Budget overrun is exit 3, distinct from exit 1 — different fix,
  // different owner (SPEC §7). Takes precedence over the findings gate.
  if (findings.some((f) => f.ruleId === "budget.resident-exceeded")) return 3;
  if (failOn === "none") return 0;
  const failing =
    failOn === "all"
      ? findings.length > 0
      : failOn === "enforced:high"
        ? findings.some((f) => f.tier === "enforced" && f.severity === "high")
        : findings.some((f) => f.tier === "enforced");
  return failing ? 1 : 0;
}
