/**
 * `chaff explain <ruleId>` (SPEC §5): claim, tier, evidence kind, and fix
 * recipe, rendered from the single registry — offline, and honest about
 * status: a planned-measured rule says its eval has not landed yet, and a
 * heuristic says it never fails a build by default.
 */
import { getRuleOrNull, rules, type RuleMeta } from "../rules/registry.js";

function wrap(text: string, width = 78, indent = "  "): string {
  const out: string[] = [];
  let line = indent;
  for (const word of text.split(/\s+/)) {
    if (line.length > indent.length && line.length + word.length + 1 > width) {
      out.push(line);
      line = indent;
    }
    line += (line.length > indent.length ? " " : "") + word;
  }
  if (line.trim().length > 0) out.push(line);
  return out.join("\n");
}

function statusLine(rule: RuleMeta): string | null {
  if (rule.plannedMeasured === true) {
    return (
      "planned measured rule — currently tier heuristic with NO committed eval; " +
      "it reports nothing and gates nothing until its battery passes the SPEC §8 " +
      "admission test (M5). The tier flips only with the evidence committed."
    );
  }
  if (rule.tier === "heuristic") {
    return (
      "heuristic: a behavioral claim we believe and have not measured — labeled " +
      "unmeasured in every reporter line, excluded from the chaff score, and never " +
      "fails a build by default."
    );
  }
  if (rule.evidence === "structural") {
    return (
      "structural: a deterministic fact about the artifact that asserts nothing " +
      "about behavior, so it needs no eval (SPEC §6)."
    );
  }
  return null;
}

export function formatExplain(ruleId: string): string | null {
  const rule = getRuleOrNull(ruleId);
  if (rule === null) return null;
  const lines: string[] = [];
  lines.push(`${rule.id} · ${rule.tier} · ${rule.evidence} · ${rule.severity}`);
  lines.push("");
  lines.push("CLAIM");
  lines.push(wrap(rule.claim));
  lines.push("");
  lines.push("RATIONALE");
  lines.push(wrap(rule.rationale));
  lines.push("");
  lines.push("FIX");
  lines.push(wrap(rule.fix));
  const status = statusLine(rule);
  if (status !== null) {
    lines.push("");
    lines.push("STATUS");
    lines.push(wrap(status));
  }
  return `${lines.join("\n")}\n`;
}

export function knownRuleIds(): string[] {
  return rules.map((r) => r.id);
}
