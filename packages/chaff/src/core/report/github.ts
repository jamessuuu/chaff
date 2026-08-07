/**
 * GitHub reporter (SPEC §7): workflow-command annotations on stdout plus a
 * job-summary markdown table. Enforced findings annotate as ::error;
 * heuristics as ::notice with the tier + evidence labeled in the line —
 * an unmeasured claim is labeled in EVERY reporter (SPEC §6).
 */
import type { Result, SetResult } from "../result.js";

/** GitHub workflow-command escaping (properties and message differ). */
function escapeData(s: string): string {
  return s.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeProp(s: string): string {
  return escapeData(s).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

function fmt(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatGithub(result: Result): string {
  const lines: string[] = [];
  for (const set of result.sets) {
    for (const f of set.findings) {
      const command = f.tier === "enforced" ? "error" : "notice";
      const title = `chaff ${f.ruleId} [${f.tier} · ${f.evidence} · ${f.severity}]`;
      const props = [
        `file=${escapeProp(f.file)}`,
        `line=${String(f.span.startLine)}`,
        `col=${String(f.span.startCol)}`,
        `endLine=${String(f.span.endLine)}`,
        `endColumn=${String(f.span.endCol)}`,
        `title=${escapeProp(title)}`,
      ].join(",");
      lines.push(`::${command} ${props}::${escapeData(`[${f.tier} · ${f.evidence}] ${f.message}`)}`);
    }
    for (const n of set.notAnalyzed) {
      lines.push(`::warning file=${escapeProp(n.path)}::${escapeData(`not analyzed — ${n.reason}`)}`);
    }
  }
  if (lines.length === 0) return "";
  return `${lines.join("\n")}\n`;
}

function summarizeSet(set: SetResult, tokenizer: string): string {
  const enforced = set.findings.filter((f) => f.tier === "enforced").length;
  const heuristic = set.findings.filter((f) => f.tier === "heuristic").length;
  return `| ${set.id} | ${fmt(set.profile.resident.tokens)} ref tok (${tokenizer}) | ${fmt(set.score.chaffTokens)} / ${fmt(set.score.residentTokens)} = ${set.score.chaffPct.toFixed(1)}% | ${String(enforced)} | ${String(heuristic)} |`;
}

/** Job-summary markdown (SPEC §5 Action: score, resident tokens, per-tier counts). */
export function formatGithubSummary(result: Result): string {
  const lines = [
    "## chaff",
    "",
    `tokenizer: \`${result.tokenizer}\` · ruleset v${String(result.rulesetVersion)}`,
    "",
    "| set | resident | chaff (enforced, spans deduped) | enforced | heuristic |",
    "|---|---|---|---|---|",
    ...result.sets.map((s) => summarizeSet(s, result.tokenizer)),
    "",
  ];
  return `${lines.join("\n")}\n`;
}
