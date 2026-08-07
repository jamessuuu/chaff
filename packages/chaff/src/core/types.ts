/**
 * The unit of analysis (SPEC §2): a ContextSet is fully materialized before
 * core sees it. Core never reads a file, never opens a socket — anything
 * that requires I/O (reading entries, checking @-import targets) happens in
 * src/node and arrives here as data.
 */
import type { Span } from "./result.js";

export type Harness = "claude-code" | "generic";
export type LoadClass = "resident" | "on-demand";
export type EntryOrigin = "config" | "discovered" | "import" | "hook-log";

export type EntryKind =
  | "claude-md"
  | "agents-md"
  | "rule-md"
  | "memory-index"
  | "memory-topic"
  | "skill"
  | "subagent"
  | "system-prompt"
  | "tool-defs"
  | "unknown";

/** An @-import reference found in an entry, resolution pre-computed by the loader. */
export interface ImportRef {
  /** The token as written, including the leading `@`. */
  raw: string;
  /** The path as written (raw minus `@`). */
  path: string;
  /**
   * Root-relative POSIX path when the target resolves inside the set root;
   * otherwise the path as written (determinism: a Result never contains a
   * machine-absolute path).
   */
  resolved: string;
  /** Whether the resolved target existed at materialization time. */
  exists: boolean;
  /**
   * The target resolves outside the set root (SPEC §9): resolved and
   * materialized, but marked and counted separately — Claude Code gates
   * these behind an approval dialog, so they may not actually be resident.
   */
  external: boolean;
  /**
   * The target is an ancestor in the current import chain (SPEC §9): the
   * cycle is broken at first repeat, the target is not re-materialized,
   * and core raises `import.cycle`.
   */
  cycle: boolean;
  /**
   * Following this import would exceed the documented four-hop maximum
   * (SPEC Appendix): the target is NOT materialized — it never loads —
   * and core raises `import.depth-exceeded`.
   */
  depthExceeded: boolean;
  /** Char offsets into the entry's normalized text (core-internal; never serialized). */
  charStart: number;
  charEnd: number;
  span: Span;
}

export interface Entry {
  /**
   * Root-relative POSIX path for in-root entries. Declared entries outside
   * the root (ancestor CLAUDE.md, `~/.claude/CLAUDE.md`) keep the path as
   * written — a Result never contains a machine-absolute path (determinism).
   */
  path: string;
  kind: EntryKind;
  load: LoadClass;
  origin: EntryOrigin;
  importedBy?: string;
  /**
   * Entry materialized from an @-import that resolves outside the set root
   * (SPEC §9): counted separately, never in the resident total.
   */
  external?: boolean;
  /** UTF-8 byte length of the normalized text. */
  bytes: number;
  /** Normalized text (BOM stripped, CRLF → LF). All spans index into this. */
  text: string;
  /** @-import references, resolution pre-computed by the node loader. */
  imports?: ImportRef[];
}

export interface ContextSet {
  id: string;
  harness: Harness;
  /** Absolute root on the materializing machine. Never serialized into a Result. */
  root: string;
  entries: Entry[];
  model?: string;
  budget?: { residentTokens?: number; lines?: number };
}
