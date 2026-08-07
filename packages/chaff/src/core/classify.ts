/**
 * Kind + load classification (SPEC §2 Decision 1 / §3 table). Pure: the
 * node loader feeds it path shapes and parsed facts; nothing here touches
 * the filesystem.
 *
 * claude-code harness, doc-derived and cited (code.claude.com/docs/en/memory):
 *  - ancestor CLAUDE.md / CLAUDE.local.md → resident ("loaded in full at launch")
 *  - @-imports → resident, inlined at launch (they inherit the importer's class)
 *  - .claude/rules/*.md without `paths:` frontmatter → resident; with `paths:` → on-demand
 *  - skill / subagent bodies → on-demand; their frontmatter `description` is
 *    the resident part (accounted separately in core/analyze)
 *  - MEMORY.md → resident up to the 200-line / 25 KB cut; topic files → on-demand
 *  - subdirectory CLAUDE.md → on-demand ("load on demand")
 *  - tool definitions → resident (sent with every request)
 *
 * generic harness: nothing is resident unless declared. Guessing is not
 * permitted — an undeclared entry is `load: "on-demand"` with a printed note.
 */
import type { EntryKind, Harness, LoadClass } from "./types.js";

/** Path facts the classifier consumes. `path` is the entry's display path (POSIX). */
export interface ClassifyInput {
  path: string;
  /** Declared kind from config, if any (wins over inference). */
  declaredKind?: EntryKind | undefined;
  /** Declared load from config, if any (wins over harness inference). */
  declaredLoad?: LoadClass | undefined;
  /** rule-md only: the YAML frontmatter has a `paths:` key (→ on-demand). */
  hasPathsFrontmatter?: boolean;
  /** The entry's directory contains a memory-index (MEMORY.md) in this set. */
  inMemoryDir?: boolean;
}

function basenameOf(posixPath: string): string {
  const idx = posixPath.lastIndexOf("/");
  return idx === -1 ? posixPath : posixPath.slice(idx + 1);
}

/**
 * True when the path points at or above the set root: `../`-prefixed
 * (ancestor walk) or `~/`-prefixed (user memory). Ancestor CLAUDE.md files
 * are loaded in full at launch, exactly like the root one.
 */
function isAboveRoot(posixPath: string): boolean {
  return posixPath.startsWith("../") || posixPath === ".." || posixPath.startsWith("~/");
}

export function inferKind(path: string, inMemoryDir = false): EntryKind {
  const base = basenameOf(path);
  if (base === "CLAUDE.md" || base === "CLAUDE.local.md") return "claude-md";
  if (base === "AGENTS.md") return "agents-md";
  if (base === "MEMORY.md") return "memory-index";
  if (base === "SKILL.md") return "skill";
  if (base === ".mcp.json" || path.endsWith(".json")) return "tool-defs";
  if (/(^|\/)\.claude\/rules\//.test(path)) return "rule-md";
  if (/(^|\/)\.claude\/agents\//.test(path)) return "subagent";
  if (/(^|\/)\.claude\/skills\//.test(path)) return "skill";
  if (inMemoryDir && path.endsWith(".md")) return "memory-topic";
  // Any other markdown declared into a set is an instruction file — that is
  // what declaring it asserts. Load class still follows the table below.
  return "claude-md";
}

/** The §3 load table for the claude-code harness. */
function claudeCodeLoad(path: string, kind: EntryKind, input: ClassifyInput): LoadClass {
  switch (kind) {
    case "claude-md":
    case "agents-md": {
      // Root-level, `.claude/CLAUDE.md`, and ancestor/user files are loaded
      // in full at launch; subdirectory CLAUDE.md files load on demand.
      if (!path.includes("/")) return "resident";
      if (path === ".claude/CLAUDE.md") return "resident";
      if (isAboveRoot(path)) return "resident";
      return "on-demand";
    }
    case "rule-md":
      return input.hasPathsFrontmatter === true ? "on-demand" : "resident";
    case "memory-index":
      return "resident"; // up to the 200-line / 25 KB cut (core/memory)
    case "memory-topic":
      return "on-demand";
    case "skill":
    case "subagent":
      return "on-demand"; // body; the frontmatter description is the resident part
    case "system-prompt":
    case "tool-defs":
      return "resident";
    case "unknown":
      return "on-demand";
  }
}

export interface Classified {
  kind: EntryKind;
  load: LoadClass;
  /** generic harness, undeclared load: the printed-note contract (Decision 1). */
  note: string | null;
}

export function classifyEntry(harness: Harness, input: ClassifyInput): Classified {
  const kind = input.declaredKind ?? inferKind(input.path, input.inMemoryDir ?? false);
  if (input.declaredLoad !== undefined) {
    return { kind, load: input.declaredLoad, note: null };
  }
  if (harness === "generic") {
    // Guessing is not permitted (Decision 1).
    return {
      kind,
      load: "on-demand",
      note: `${input.path}: generic harness, no declared load — counted on-demand (declare "load" to assert residency)`,
    };
  }
  return { kind, load: claudeCodeLoad(input.path, kind, input), note: null };
}
