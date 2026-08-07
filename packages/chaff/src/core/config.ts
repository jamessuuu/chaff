/**
 * chaff.config.json schema (SPEC §3). Canonical config is JSON and contains
 * NO executable code — the web app parses configs, so a JS config would be
 * an RCE surface. `.mjs`/`.ts` configs are accepted by the Node CLI via
 * dynamic import for `defineConfig()` ergonomics (src/node/config-loader),
 * but whatever they export lands here and is Zod-parsed like any other
 * untrusted input.
 *
 * Strict everywhere: unknown keys are REJECTED (SPEC §3), so a typoed
 * option fails loudly instead of silently doing nothing.
 */
import { z } from "zod";

const ENTRY_KINDS = [
  "claude-md",
  "agents-md",
  "rule-md",
  "memory-index",
  "memory-topic",
  "skill",
  "subagent",
  "system-prompt",
  "tool-defs",
  "unknown",
] as const;

export const EntryDeclSchema = z.strictObject({
  /** Literal path or glob (`*`, `**`, `?`), POSIX separators, root-relative. */
  path: z.string().min(1),
  /** Declared kind — overrides path-based inference (e.g. `.mcp.json` → tool-defs). */
  kind: z.enum(ENTRY_KINDS).optional(),
  /** Declared load class — overrides harness inference (Decision 1). */
  load: z.enum(["resident", "on-demand"]).optional(),
});

export const BudgetSchema = z.strictObject({
  residentTokens: z.number().int().positive().optional(),
  lines: z.number().int().positive().optional(),
});

export const SetDeclSchema = z.strictObject({
  model: z.string().min(1).optional(),
  budget: BudgetSchema.optional(),
  entries: z.array(EntryDeclSchema).min(1),
});

export const FailOnSchema = z.enum(["none", "enforced", "enforced:high", "all"]);

export const ChaffConfigSchema = z.strictObject({
  /**
   * Load-classification profile (Decision 1). Defaults to "claude-code" —
   * the documented, cited profile this tool is built around; pass
   * `"generic"` (or `--harness generic`) for declaration-only semantics.
   */
  harness: z.enum(["claude-code", "generic"]).default("claude-code"),
  sets: z
    .record(z.string().min(1), SetDeclSchema)
    .refine((sets) => Object.keys(sets).length > 0, { message: "at least one set is required" }),
  /** Rule ids suppressed everywhere (merged with --ignore). */
  ignore: z.array(z.string().min(1)).default([]),
  failOn: FailOnSchema.default("enforced"),
  /** "auto" = system date (printed); an ISO date pins date-relative rules. */
  today: z
    .union([z.literal("auto"), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "ISO date (YYYY-MM-DD)")])
    .default("auto"),
});

export type EntryDecl = z.infer<typeof EntryDeclSchema>;
export type SetDecl = z.infer<typeof SetDeclSchema>;
export type FailOn = z.infer<typeof FailOnSchema>;
export type ChaffConfig = z.infer<typeof ChaffConfigSchema>;
/** The shape an author writes (before Zod defaults are applied). */
export type ChaffConfigInput = z.input<typeof ChaffConfigSchema>;

/**
 * Identity helper for `.mjs`/`.ts` configs: gives authors completion and
 * type-checking. The returned object is still Zod-parsed at the boundary —
 * defineConfig is ergonomics, not validation.
 */
export function defineConfig(config: ChaffConfigInput): ChaffConfigInput {
  return config;
}
