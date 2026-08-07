/**
 * Ref-token counting (SPEC §3 Decision 5). Default and only M1 tokenizer:
 * o200k_base via gpt-tokenizer — pure JS, identical in Node and browser,
 * offline, deterministic. Every number chaff prints is labeled with this
 * name; Claude counts become a calibrated band at M4, never a point.
 */
import { countTokens } from "gpt-tokenizer/encoding/o200k_base";

export const REF_TOKENIZER = "o200k_base";

export function countRefTokens(text: string): number {
  if (text.length === 0) return 0;
  return countTokens(text);
}
