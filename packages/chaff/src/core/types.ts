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

/** An @-import reference found in an entry, existence pre-checked by the loader. */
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
  /** Char offsets into the entry's normalized text (core-internal; never serialized). */
  charStart: number;
  charEnd: number;
  span: Span;
}

export interface Entry {
  /** Root-relative POSIX path. Never absolute, never backslashes (determinism). */
  path: string;
  kind: EntryKind;
  load: LoadClass;
  origin: EntryOrigin;
  importedBy?: string;
  /** UTF-8 byte length of the normalized text. */
  bytes: number;
  /** Normalized text (BOM stripped, CRLF → LF). All spans index into this. */
  text: string;
  /** @-import references (M1: extracted + existence-checked by the node loader). */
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
