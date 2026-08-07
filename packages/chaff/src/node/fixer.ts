/**
 * `--fix` applier (SPEC §1/§5): MECHANICAL, span-local edits only — chaff
 * proposes, never rewrites prose. A finding is applied iff its fix says
 * `mechanical: true` and carries a patch; the patch replaces exactly the
 * fix span (or the finding span when no separate fix span exists).
 *
 * Spans are byte offsets into NORMALIZED text (BOM stripped, CRLF → LF);
 * the on-disk file may differ, so offsets are mapped back through a
 * normalized→raw offset map before splicing. Everything outside the span —
 * including the file's original BOM and line endings — is preserved
 * byte-for-byte.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { charOffsetAtByte } from "../core/normalize.js";
import type { Finding, Result } from "../core/result.js";
import type { ContextSet } from "../core/types.js";

export interface AppliedFix {
  file: string;
  ruleId: string;
  description: string;
}

export interface FixOutcome {
  applied: AppliedFix[];
  /** Fixable findings that could not be applied, with the reason. */
  skipped: { file: string; ruleId: string; reason: string }[];
}

/**
 * Map from normalized char offsets to raw char offsets. Index n = raw
 * offset of normalized char n; index normLength = raw length.
 */
function normalizedToRawMap(raw: string): number[] {
  const map: number[] = [];
  let i = 0;
  if (raw.charCodeAt(0) === 0xfeff) i = 1; // BOM: stripped before offset 0
  while (i < raw.length) {
    map.push(i);
    if (raw.charCodeAt(i) === 13 /* \r */) {
      i += raw.charCodeAt(i + 1) === 10 /* \n */ ? 2 : 1; // \r\n or lone \r → one \n
    } else {
      i += 1;
    }
  }
  map.push(raw.length);
  return map;
}

interface Splice {
  rawStart: number;
  rawEnd: number;
  patch: string;
  ruleId: string;
  description: string;
}

/** In-root display path ⇒ safe to write. Ancestor/user/absolute paths are not ours to edit. */
function isInRoot(entryPath: string): boolean {
  return (
    !entryPath.startsWith("../") &&
    !entryPath.startsWith("~/") &&
    !path.isAbsolute(entryPath) &&
    entryPath !== ".."
  );
}

export async function applyFixes(sets: readonly ContextSet[], result: Result): Promise<FixOutcome> {
  const applied: AppliedFix[] = [];
  const skipped: FixOutcome["skipped"] = [];

  // Group fixable findings by absolute file path.
  const perFile = new Map<string, { set: ContextSet; entryPath: string; findings: Finding[] }>();
  for (const [i, setResult] of result.sets.entries()) {
    const set = sets[i];
    if (set === undefined) continue;
    for (const f of setResult.findings) {
      if (f.fix?.mechanical !== true || f.fix.patch === undefined) continue;
      if (!isInRoot(f.file)) {
        skipped.push({ file: f.file, ruleId: f.ruleId, reason: "outside the set root" });
        continue;
      }
      const abs = path.join(set.root, f.file);
      const bucket = perFile.get(abs) ?? { set, entryPath: f.file, findings: [] };
      bucket.findings.push(f);
      perFile.set(abs, bucket);
    }
  }

  for (const [abs, bucket] of perFile) {
    const entry = bucket.set.entries.find((e) => e.path === bucket.entryPath);
    if (entry === undefined) continue;
    const raw = await readFile(abs, "utf8");
    const map = normalizedToRawMap(raw);

    const splices: Splice[] = [];
    for (const f of bucket.findings) {
      const span = f.fix?.span ?? f.span;
      const patch = f.fix?.patch ?? "";
      const startChar = charOffsetAtByte(entry.text, span.byteStart);
      const endChar = charOffsetAtByte(entry.text, span.byteEnd);
      const rawStart = startChar !== null ? map[startChar] : undefined;
      const rawEnd = endChar !== null ? map[endChar] : undefined;
      if (rawStart === undefined || rawEnd === undefined || rawStart > rawEnd) {
        skipped.push({ file: f.file, ruleId: f.ruleId, reason: "span does not map to the on-disk file" });
        continue;
      }
      splices.push({
        rawStart,
        rawEnd,
        patch,
        ruleId: f.ruleId,
        description: f.fix?.description ?? "mechanical fix",
      });
    }

    // Apply back-to-front; drop overlapping splices (first wins, determinism).
    splices.sort((a, b) => b.rawStart - a.rawStart || b.rawEnd - a.rawEnd);
    let text = raw;
    let lastStart = Number.POSITIVE_INFINITY;
    for (const s of splices) {
      if (s.rawEnd > lastStart) {
        skipped.push({ file: bucket.entryPath, ruleId: s.ruleId, reason: "overlaps another applied fix" });
        continue;
      }
      text = text.slice(0, s.rawStart) + s.patch + text.slice(s.rawEnd);
      lastStart = s.rawStart;
      applied.push({ file: bucket.entryPath, ruleId: s.ruleId, description: s.description });
    }
    if (text !== raw) await writeFile(abs, text, "utf8");
  }

  return { applied, skipped };
}
