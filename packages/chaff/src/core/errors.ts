/**
 * Typed error taxonomy (SPEC §12.5). Users see `chaff: error <CODE> — <msg>`,
 * never a stack trace. The CLI maps codes to exit codes (§7):
 * ENTRY_UNREADABLE → 2, CONFIG_INVALID → 4, everything else → 5.
 */
export type ChaffErrorCode =
  | "ENTRY_UNREADABLE"
  | "SET_TOO_LARGE"
  | "BUDGET_MODEL_MISSING"
  | "CALIBRATION_MISSING"
  | "TOKENIZER_DOWNGRADED"
  | "CONFIG_INVALID"
  | "INTERNAL";

export class ChaffError extends Error {
  constructor(
    readonly code: ChaffErrorCode,
    message: string
  ) {
    super(message);
    this.name = "ChaffError";
  }
}
