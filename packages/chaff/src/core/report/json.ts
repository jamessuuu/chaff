/**
 * JSON reporter — the public API (SPEC §2). Canonical serialization:
 * Zod-parse (which rebuilds the object in schema key order), 2-space
 * indent, trailing newline. Same input ⇒ byte-identical output, pinned by
 * a unit test and the determinism eval.
 */
import { ResultSchema, type Result } from "../result.js";

export function toCanonicalJson(result: Result): string {
  const validated = ResultSchema.parse(result);
  return `${JSON.stringify(validated, null, 2)}\n`;
}
