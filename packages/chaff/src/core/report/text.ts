/**
 * Text reporter (SPEC §7 shape): the RESIDENT total is broken down by
 * entry (imports rolled into their importing file, skill descriptions
 * aggregated), every line that carries a token number names the tokenizer,
 * and the chaff numerator is always printed beside the percentage —
 * a ratio alone is a vanity metric (Decision 6).
 */
import type { EntryProfile, Result, SetResult } from "../result.js";

/** Locale-independent thousands separator (determinism: no toLocaleString). */
function fmt(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function fmtPct(pct: number): string {
  return `${pct.toFixed(1)}%`;
}

function plural(n: number, word: string): string {
  return `${String(n)} ${word}${n === 1 ? "" : "s"}`;
}

interface BreakdownLine {
  label: string;
  tokens: number;
  annotation: string | null;
}

/**
 * Resident breakdown (SPEC §7): one line per resident entry that is not an
 * import — import-materialized entries are inlined at launch, so their
 * tokens roll up into the importing file's line, with the imported share
 * noted as `@imports N`.
 */
function residentBreakdown(set: SetResult): BreakdownLine[] {
  const entries = set.profile.entries;
  const byPath = new Map(entries.map((e) => [e.path, e]));

  /** Follow importedBy links to the first non-import root entry. */
  const rootOf = (e: EntryProfile): EntryProfile => {
    let current = e;
    const seen = new Set<string>([current.path]);
    while (current.importedBy !== undefined) {
      const parent = byPath.get(current.importedBy);
      if (parent === undefined || seen.has(parent.path)) break;
      seen.add(parent.path);
      current = parent;
    }
    return current;
  };

  const importTokens = new Map<string, number>();
  for (const e of entries) {
    if (e.importedBy === undefined || e.external) continue;
    if (e.load !== "resident") continue;
    const root = rootOf(e);
    importTokens.set(root.path, (importTokens.get(root.path) ?? 0) + e.tokens);
  }

  const lines: BreakdownLine[] = [];
  for (const e of entries) {
    if (e.load !== "resident" || e.external || e.importedBy !== undefined) continue;
    const imported = importTokens.get(e.path) ?? 0;
    const parts: string[] = [];
    if (imported > 0) parts.push(`@imports ${fmt(imported)}`);
    if (e.commentTokens > 0) parts.push(`html comments ${fmt(e.commentTokens)}`);
    if (e.lines > 200) parts.push(`${fmt(e.lines)} lines — over the 200-line guide`);
    // Decision 4: ground-truthed residency is printed on every entry.
    if (e.origin === "hook-log") parts.push("origin hook-log");
    lines.push({
      label: e.path,
      tokens: e.tokens + imported,
      annotation: parts.length > 0 ? `(${parts.join(" · ")})` : null,
    });
  }
  if (set.profile.descriptions.count > 0) {
    lines.push({
      label: `skill descriptions ×${String(set.profile.descriptions.count)}`,
      tokens: set.profile.descriptions.tokens,
      annotation: null,
    });
  }
  return lines;
}

function renderBreakdown(lines: BreakdownLine[]): string[] {
  const labelWidth = Math.max(0, ...lines.map((l) => l.label.length));
  const tokenWidth = Math.max(0, ...lines.map((l) => fmt(l.tokens).length));
  return lines.map(
    (l) =>
      `  ${l.label.padEnd(labelWidth)}  ${fmt(l.tokens).padStart(tokenWidth)}` +
      (l.annotation === null ? "" : `  ${l.annotation}`)
  );
}

function profileSections(set: SetResult, tokenizer: string, listOnDemand: boolean): string[] {
  const lines: string[] = [];
  const width = Math.max(
    fmt(set.profile.resident.tokens).length,
    fmt(set.profile.onDemand.tokens).length,
    fmt(set.profile.dropped.tokens).length,
    fmt(set.profile.external.tokens).length,
    fmt(set.score.chaffTokens).length
  );
  const pad = (n: number): string => fmt(n).padStart(width);

  lines.push(
    `RESIDENT   ${pad(set.profile.resident.tokens)} ref tok (${tokenizer}) · ${plural(set.profile.resident.files, "file")}`
  );
  lines.push(...renderBreakdown(residentBreakdown(set)));

  if (set.profile.onDemand.files > 0) {
    lines.push(
      `ON-DEMAND  ${pad(set.profile.onDemand.tokens)} ref tok (${tokenizer}) · ${plural(set.profile.onDemand.files, "file")}`
    );
    if (listOnDemand) {
      const onDemand = set.profile.entries.filter((e) => e.load === "on-demand" && !e.external);
      lines.push(
        ...renderBreakdown(
          onDemand.map((e) => {
            const parts: string[] = [];
            if (e.descriptionTokens > 0) parts.push(`description ${fmt(e.descriptionTokens)} resident`);
            if (e.origin === "hook-log") parts.push("origin hook-log");
            return {
              label: e.path,
              tokens: e.tokens,
              annotation: parts.length > 0 ? `(${parts.join(" · ")})` : null,
            };
          })
        )
      );
    }
  }
  if (set.profile.dropped.tokens > 0) {
    lines.push(
      `DROPPED    ${pad(set.profile.dropped.tokens)} ref tok (${tokenizer}) — past a documented read limit, never loads`
    );
  }
  if (set.profile.external.files > 0) {
    lines.push(
      `EXTERNAL   ${pad(set.profile.external.tokens)} ref tok (${tokenizer}) · ${plural(set.profile.external.files, "file")} — imports outside the root, approval-gated, counted separately`
    );
  }
  return lines;
}

function formatSet(set: SetResult, tokenizer: string): string {
  const lines: string[] = [];
  lines.push(`chaff · set "${set.id}" · ${tokenizer}`);
  lines.push("");

  lines.push(...profileSections(set, tokenizer, false));

  const width = Math.max(fmt(set.score.chaffTokens).length, fmt(set.score.unverifiedTokens).length);
  lines.push(
    `CHAFF      ${fmt(set.score.chaffTokens).padStart(width)} / ${fmt(set.score.residentTokens)} ref tok (${tokenizer}) = ${fmtPct(set.score.chaffPct)} · enforced findings only, spans deduped`
  );
  if (set.score.unverifiedTokens > 0) {
    lines.push(
      `UNVERIFIED ${fmt(set.score.unverifiedTokens).padStart(width)} ref tok (${tokenizer}) flagged by heuristics — excluded from the score above`
    );
  }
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

/**
 * `chaff profile` output (SPEC §5): resident/on-demand accounting only —
 * no findings, no score, no gate. On-demand entries are listed here (the
 * breakdown is the profiler's whole point).
 */
export function formatProfile(result: Result): string {
  const sections = result.sets.map((set) => {
    const lines: string[] = [];
    lines.push(`chaff · set "${set.id}" · ${result.tokenizer}`);
    lines.push("");
    lines.push(...profileSections(set, result.tokenizer, true));
    if (set.notAnalyzed.length > 0) {
      lines.push("");
      lines.push(`NOT ANALYZED (${String(set.notAnalyzed.length)})`);
      for (const n of set.notAnalyzed) {
        lines.push(`  ${n.path} — ${n.reason}`);
      }
    }
    return lines.join("\n");
  });
  return `${sections.join("\n\n")}\n`;
}
