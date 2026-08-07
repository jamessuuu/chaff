/**
 * Result schema (SPEC §2). The JSON reporter's output *is* the public API:
 * schema-versioned, Zod-validated at every read AND write boundary, and
 * serialized canonically (schema key order, 2-space indent, trailing
 * newline) so identical inputs produce byte-identical JSON on every OS.
 */
import { z } from "zod";

export const SpanSchema = z.strictObject({
  startLine: z.number().int().positive(),
  startCol: z.number().int().positive(),
  endLine: z.number().int().positive(),
  endCol: z.number().int().positive(),
  byteStart: z.number().int().nonnegative(),
  byteEnd: z.number().int().nonnegative(),
});

export const TokenCountSchema = z.strictObject({
  count: z.number().int().nonnegative(),
  tokenizer: z.string().min(1),
});

/** Populated only for measured rules (lands at M5, SPEC §8). */
export const MeasuredSchema = z.strictObject({
  runId: z.string().min(1),
  model: z.string().min(1),
  metric: z.string().min(1),
  deltaPct: z.number(),
  ci95: z.tuple([z.number(), z.number()]),
  k: z.number().int().positive(),
  items: z.number().int().positive(),
  measuredAt: z.string().min(1),
});

export const FixSchema = z.strictObject({
  mechanical: z.boolean(),
  description: z.string().min(1),
  patch: z.string().optional(),
});

export const FindingSchema = z.strictObject({
  ruleId: z.string().min(1),
  tier: z.enum(["enforced", "heuristic"]),
  evidence: z.enum(["measured", "structural", "unmeasured"]),
  severity: z.enum(["high", "medium", "low", "info"]),
  message: z.string().min(1),
  file: z.string().min(1),
  span: SpanSchema,
  load: z.enum(["resident", "on-demand"]),
  tokens: TokenCountSchema,
  fix: FixSchema.optional(),
  measured: MeasuredSchema.optional(),
});

export const EntryProfileSchema = z.strictObject({
  path: z.string().min(1),
  kind: z.string().min(1),
  load: z.enum(["resident", "on-demand"]),
  /** Ref tokens this entry contributes to its load class (after HTML-comment stripping; after the read-limit cut for memory-index). */
  tokens: z.number().int().nonnegative(),
  /** Ref tokens past a documented read limit — never load (SPEC §2 Decision 2). */
  droppedTokens: z.number().int().nonnegative(),
});

export const ProfileSchema = z.strictObject({
  tokenizer: z.string().min(1),
  resident: z.strictObject({
    tokens: z.number().int().nonnegative(),
    files: z.number().int().nonnegative(),
  }),
  onDemand: z.strictObject({
    tokens: z.number().int().nonnegative(),
    files: z.number().int().nonnegative(),
  }),
  dropped: z.strictObject({
    tokens: z.number().int().nonnegative(),
  }),
  entries: z.array(EntryProfileSchema),
});

/** SPEC §7 Decision 6 — absolute numerator always beside the percentage. */
export const ScoreSchema = z.strictObject({
  residentTokens: z.number().int().nonnegative(),
  chaffTokens: z.number().int().nonnegative(),
  chaffPct: z.number().nonnegative(),
});

export const NotAnalyzedSchema = z.strictObject({
  path: z.string().min(1),
  reason: z.string().min(1),
});

export const SetResultSchema = z.strictObject({
  id: z.string().min(1),
  profile: ProfileSchema,
  findings: z.array(FindingSchema),
  score: ScoreSchema,
  notAnalyzed: z.array(NotAnalyzedSchema),
});

export const ResultSchema = z.strictObject({
  formatVersion: z.literal(1),
  chaffVersion: z.string().min(1),
  rulesetVersion: z.number().int().positive(),
  tokenizer: z.string().min(1),
  /** Calibration manifest date (tokenizers/calibration.<date>.json). Lands at M4; null until then. */
  calibration: z.string().nullable(),
  /** Pricing manifest date (pricing.<date>.json). Lands at M4; null until then. */
  pricingManifest: z.string().nullable(),
  analyzedAt: z.string().min(1),
  sets: z.array(SetResultSchema),
});

export type Span = z.infer<typeof SpanSchema>;
export type Finding = z.infer<typeof FindingSchema>;
export type EntryProfile = z.infer<typeof EntryProfileSchema>;
export type Profile = z.infer<typeof ProfileSchema>;
export type Score = z.infer<typeof ScoreSchema>;
export type SetResult = z.infer<typeof SetResultSchema>;
export type Result = z.infer<typeof ResultSchema>;

/** Read boundary (SPEC §12.1): every Result entering chaff is Zod-parsed. */
export function parseResult(value: unknown): Result {
  return ResultSchema.parse(value);
}

/**
 * YAML frontmatter boundary: tolerated shape is any mapping; unknown keys
 * are fine (per-kind schemas land at M2+). Non-mapping frontmatter makes
 * the entry unanalyzable (SPEC §9 failure contract).
 */
export const FrontmatterSchema = z.record(z.string(), z.unknown());
