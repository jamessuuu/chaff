/**
 * CLI wiring (SPEC §5/§7). This module is testable: `runCli` takes argv and
 * an IO sink and RETURNS the exit code — src/cli/main.ts is the only place
 * that calls process.exit.
 *
 * Exit codes (§7): 0 clean · 1 findings at/above --fail-on · 2 input/parse
 * failure · 3 budget exceeded · 4 usage/config error · 5 internal. Errors
 * print as `chaff: error <CODE> — <msg>`, never a stack trace (§12.5).
 */
import { appendFile } from "node:fs/promises";

import { Command, CommanderError, Option } from "commander";

import { analyzeSets, type AnalyzeOptions } from "../core/analyze.js";
import type { FailOn } from "../core/config.js";
import { ChaffError } from "../core/errors.js";
import { formatExplain, knownRuleIds } from "../core/report/explain.js";
import { formatGithub, formatGithubSummary } from "../core/report/github.js";
import { toCanonicalJson } from "../core/report/json.js";
import { formatProfile, formatText } from "../core/report/text.js";
import type { Result } from "../core/result.js";
import { getRuleOrNull } from "../core/rules/registry.js";
import { CHAFF_VERSION } from "../core/version.js";
import { initConfig } from "../node/discovery.js";
import { applyFixes } from "../node/fixer.js";
import { loadSets, type LoadSetOptions } from "../node/loader.js";

export interface CliIo {
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  cwd: string;
  /** Environment view (main.ts passes process.env). Used for GITHUB_STEP_SUMMARY. */
  env?: Record<string, string | undefined>;
}

type Reporter = "text" | "json" | "github";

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
  reporter?: Reporter;
  fix?: boolean;
  summary?: boolean;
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
        `${flag}: unknown rule id "${id}" — run \`chaff explain <ruleId>\` with one of: ${knownRuleIds().join(", ")}`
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
  io: CliIo | null,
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
  io?.stderr(`chaff: note — date-relative rules use the system date ${today} (pass --today to pin)\n`);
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
    .option("--json", "shorthand for --reporter json");
}

async function runAnalyze(
  io: CliIo,
  paths: string[],
  options: AnalyzeCliOptions
): Promise<number> {
  const loadOpts = loaderOptions(io, options, paths);
  const { sets, config } = await loadSets(loadOpts);
  const today = resolveToday(io, options.today, config?.today);
  const ignore = [...(config?.ignore ?? []), ...(parseRuleList("--ignore", options.ignore) ?? [])];
  const only = parseRuleList("--only", options.only);
  const analyzeOpts: AnalyzeOptions = {
    today,
    ...(only !== undefined ? { only } : {}),
    ...(ignore.length > 0 ? { ignore } : {}),
  };

  let result = analyzeSets(sets, analyzeOpts);

  if (options.fix === true) {
    // Apply mechanical fixes (span-local, never prose rewrites — SPEC §5),
    // then re-materialize and re-analyze so the report and the exit code
    // describe the post-fix state.
    const outcome = await applyFixes(sets, result);
    for (const s of outcome.skipped) {
      io.stderr(`chaff: note — fix skipped (${s.reason}): ${s.ruleId} in ${s.file}\n`);
    }
    if (outcome.applied.length > 0) {
      const files = new Set(outcome.applied.map((a) => a.file)).size;
      io.stderr(
        `chaff: fixed ${String(outcome.applied.length)} finding(s) in ${String(files)} file(s)\n`
      );
      const reloaded = await loadSets(loadOpts);
      result = analyzeSets(reloaded.sets, analyzeOpts);
    }
  }

  const reporter: Reporter = options.reporter ?? (options.json === true ? "json" : "text");
  if (reporter === "json") io.stdout(toCanonicalJson(result));
  else if (reporter === "github") io.stdout(formatGithub(result));
  else io.stdout(formatText(result));

  if (options.summary === true) {
    const summaryPath = io.env?.GITHUB_STEP_SUMMARY;
    if (summaryPath !== undefined && summaryPath !== "") {
      await appendFile(summaryPath, formatGithubSummary(result), "utf8");
    } else {
      io.stderr("chaff: note — --summary set but GITHUB_STEP_SUMMARY is not; summary not written\n");
    }
  }

  const failOn: FailOn = options.failOn ?? config?.failOn ?? "enforced";
  return gate(result, failOn);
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
    .addOption(
      new Option("--reporter <name>", "output format").choices(["text", "json", "github"])
    )
    .option("--only <ruleIds>", "run only these rule ids (comma-separated)")
    .option("--ignore <ruleIds>", "suppress these rule ids (comma-separated)")
    .option("--fix", "apply mechanical fixes (span-local edits only, never prose rewrites)")
    .option("--summary", "append a job summary to $GITHUB_STEP_SUMMARY")
    .action(async (paths: string[], options: AnalyzeCliOptions) => {
      exitCode = await runAnalyze(io, paths, options);
    });

  addSharedOptions(
    program
      .command("profile")
      .description("resident/on-demand accounting only — no findings, no gate")
      .argument("[paths...]", "context files — override the config sets")
  ).action(async (paths: string[], options: SharedCliOptions) => {
    const { sets, config } = await loadSets(loaderOptions(io, options, paths));
    const today = resolveTodayQuiet(options.today, config?.today);
    const result = analyzeSets(sets, {
      ...(today !== undefined ? { today } : {}),
      // The profiler reports accounting, not findings (SPEC §5).
      only: [],
      ignore: knownRuleIds(),
    });
    io.stdout(options.json === true ? toCanonicalJson(result) : formatProfile(result));
    exitCode = 0;
  });

  addSharedOptions(
    program
      .command("ci")
      .description("alias: analyze --reporter=github --fail-on=enforced --summary (SPEC §5)")
  )
    .addOption(
      new Option("--fail-on <level>", "which findings fail the run (exit 1)")
        .choices(["none", "enforced", "enforced:high", "all"])
        .default("enforced")
    )
    .action(async (options: AnalyzeCliOptions) => {
      exitCode = await runAnalyze(io, [], {
        ...options,
        reporter: "github",
        summary: true,
      });
    });

  program
    .command("explain")
    .description("claim, tier, evidence kind, and fix recipe for a rule — offline, from the registry")
    .argument("<ruleId>", "rule id (e.g. import.broken-target)")
    .action((ruleId: string) => {
      const text = formatExplain(ruleId);
      if (text === null) {
        throw new ChaffError(
          "CONFIG_INVALID",
          `unknown rule id "${ruleId}" — known rules: ${knownRuleIds().join(", ")}`
        );
      }
      io.stdout(text);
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
