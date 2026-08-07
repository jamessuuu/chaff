/**
 * Minimal deterministic glob for config entry patterns (SPEC §3). Supports
 * `*` (within a segment), `**` (any depth), and `?`. No dependency, no
 * platform variance: patterns use POSIX separators, results are
 * root-relative POSIX paths, sorted ordinally.
 *
 * `**` traversal skips node_modules and .git — a context set is a handful
 * of instruction files, not a codebase (SPEC §9 set caps back this up).
 */
import { readdir } from "node:fs/promises";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".git"]);

export function isGlobPattern(pattern: string): boolean {
  return /[*?]/.test(pattern);
}

/** Compile one glob segment (no `/`) to a RegExp. `**` is handled by the walker. */
function segmentToRegExp(segment: string): RegExp {
  let out = "^";
  for (const ch of segment) {
    if (ch === "*") out += "[^/]*";
    else if (ch === "?") out += "[^/]";
    else out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`${out}$`);
}

interface Matcher {
  segments: (RegExp | "**")[];
}

function compile(pattern: string): Matcher {
  return {
    segments: pattern
      .split("/")
      .filter((s) => s.length > 0)
      .map((s) => (s === "**" ? ("**" as const) : segmentToRegExp(s))),
  };
}

/** Match a root-relative POSIX path against the compiled pattern. */
function matches(matcher: Matcher, relPath: string): boolean {
  const parts = relPath.split("/");
  const seg = matcher.segments;
  // Classic recursive ** matcher, memoized implicitly by small input sizes.
  const go = (si: number, pi: number): boolean => {
    if (si === seg.length) return pi === parts.length;
    const s = seg[si];
    if (s === "**") {
      for (let skip = pi; skip <= parts.length; skip++) {
        if (go(si + 1, skip)) return true;
      }
      return false;
    }
    if (pi >= parts.length) return false;
    const part = parts[pi];
    if (part === undefined || s?.test(part) !== true) return false;
    return go(si + 1, pi + 1);
  };
  return go(0, 0);
}

/**
 * Expand a glob pattern under `root`. Returns sorted root-relative POSIX
 * file paths. A pattern with no glob characters is NOT expanded here — the
 * loader treats it as a literal declared path (missing ⇒ exit 2, SPEC §9).
 */
export async function expandGlob(root: string, pattern: string): Promise<string[]> {
  const matcher = compile(pattern);
  const results: string[] = [];

  const walk = async (dirRel: string): Promise<void> => {
    const dirAbs = dirRel === "" ? root : path.join(root, dirRel);
    let entries;
    try {
      entries = await readdir(dirAbs, { withFileTypes: true });
    } catch {
      return; // unreadable directory: nothing matches beneath it
    }
    for (const ent of entries) {
      const rel = dirRel === "" ? ent.name : `${dirRel}/${ent.name}`;
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name)) continue;
        if (couldMatchUnder(matcher, rel)) await walk(rel);
      } else if (ent.isFile() && matches(matcher, rel)) {
        results.push(rel);
      }
    }
  };

  await walk("");
  return results.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Prune: can any path under this directory still match the pattern? */
function couldMatchUnder(matcher: Matcher, dirRel: string): boolean {
  const parts = dirRel.split("/");
  const seg = matcher.segments;
  const go = (si: number, pi: number): boolean => {
    if (pi === parts.length) return true; // pattern remainder may match deeper
    const s = seg[si];
    if (s === undefined) return false; // pattern exhausted above this depth
    if (s === "**") return true; // ** absorbs any remaining directories
    const part = parts[pi];
    if (part === undefined || !s.test(part)) return false;
    return go(si + 1, pi + 1);
  };
  return go(0, 0);
}
