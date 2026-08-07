/**
 * Text reporter (SPEC §7 shape, M1 subset): the RESIDENT line always names
 * the tokenizer, findings print rule id / tier / evidence / severity /
 * span, and the chaff numerator is always printed beside the percentage —
 * a ratio alone is a vanity metric (Decision 6).
 */
import type { Result, SetResult } from "../result.js";

/** Locale-independent thousands separator (determinism: no toLocaleString). */
function fmt(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function fmtPct(pct: number): string {
  return `${pct.toFixed(1)}%`;
}

function formatSet(set: SetResult, tokenizer: string): string {
  const lines: string[] = [];
  lines.push(`chaff · ${set.id} · ${tokenizer}`);
  lines.push("");

  const width = Math.max(
    fmt(set.profile.resident.tokens).length,
    fmt(set.profile.dropped.tokens).length,
    fmt(set.score.chaffTokens).length
  );
  const pad = (n: number): string => fmt(n).padStart(width);

  const files = set.profile.resident.files;
  lines.push(
    `RESIDENT   ${pad(set.profile.resident.tokens)} ref tok (${tokenizer}) · ${String(files)} file${files === 1 ? "" : "s"}`
  );
  if (set.profile.onDemand.files > 0) {
    lines.push(
      `ON-DEMAND  ${pad(set.profile.onDemand.tokens)} ref tok (${tokenizer}) · ${String(set.profile.onDemand.files)} file${set.profile.onDemand.files === 1 ? "" : "s"}`
    );
  }
  if (set.profile.dropped.tokens > 0) {
    lines.push(
      `DROPPED    ${pad(set.profile.dropped.tokens)} ref tok (${tokenizer}) · past a documented read limit — never loads`
    );
  }
  lines.push(
    `CHAFF      ${pad(set.score.chaffTokens)} / ${fmt(set.score.residentTokens)} ref tok (${tokenizer}) = ${fmtPct(set.score.chaffPct)} · enforced findings only, spans deduped`
  );
  lines.push("");

  if (set.findings.length === 0) {
    lines.push("FINDINGS (0) · clean");
  } else {
    lines.push(`FINDINGS (${String(set.findings.length)})`);
    for (const f of set.findings) {
      lines.push(
        `  ${f.ruleId}  [${f.tier} · ${f.evidence} · ${f.severity}]  ${f.load}  ${f.file}:${String(f.span.startLine)}:${String(f.span.startCol)}`
      );
      lines.push(`    ${f.message}`);
    }
  }

  if (set.notAnalyzed.length > 0) {
    lines.push("");
    lines.push(`NOT ANALYZED (${String(set.notAnalyzed.length)})`);
    for (const n of set.notAnalyzed) {
      lines.push(`  ${n.path} — ${n.reason}`);
    }
  }

  return lines.join("\n");
}

export function formatText(result: Result): string {
  const sections = result.sets.map((set) => formatSet(set, result.tokenizer));
  return `${sections.join("\n\n")}\n`;
}
