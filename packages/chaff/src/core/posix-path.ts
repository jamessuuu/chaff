/**
 * Minimal, pure POSIX path helpers (SPEC §4: src/core has no `node:*`
 * imports). The browser loader resolves `@`-import targets against an
 * in-memory file map — no real filesystem, so `node:path` is unavailable —
 * and needs exactly this subset of `path.posix` behavior.
 */

export function posixDirname(p: string): string {
  const idx = p.lastIndexOf("/");
  if (idx === -1) return ".";
  if (idx === 0) return "/";
  return p.slice(0, idx);
}

/** Collapses `.` / `..` segments. A leading `..` past the root is kept (relative) or dropped (absolute). */
export function posixNormalize(p: string): string {
  const isAbs = p.startsWith("/");
  const out: string[] = [];
  for (const part of p.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      const last = out.at(-1);
      if (last !== undefined && last !== "..") out.pop();
      else if (!isAbs) out.push("..");
      // absolute path: ".." above root is a no-op, matching path.posix.normalize.
    } else {
      out.push(part);
    }
  }
  const joined = out.join("/");
  if (isAbs) return `/${joined}`;
  return joined === "" ? "." : joined;
}

export function posixJoin(...parts: readonly string[]): string {
  return posixNormalize(parts.filter((p) => p.length > 0).join("/"));
}

export function posixIsAbsolute(p: string): boolean {
  return p.startsWith("/");
}

/** True when `p` (normalized, relative) climbs above its starting point. */
export function posixEscapesRoot(p: string): boolean {
  return p === ".." || p.startsWith("../");
}
