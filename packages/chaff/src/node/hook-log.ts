/**
 * InstructionsLoaded hook-log parsing (SPEC §3 Decision 4). Claude Code's
 * `InstructionsLoaded` hook "log[s] exactly which instruction files are
 * loaded, when they load, and why" — `--from-instructions-log` builds the
 * set from that ground truth instead of from inference.
 *
 * Best-effort by design: the accepted shape is PINNED here (and by the
 * fixture in evals/) — a single JSON event, or JSONL where each line is an
 * event and non-InstructionsLoaded events are ignored. A shape mismatch
 * NEVER produces a wrong number: the caller degrades to modeled
 * classification with a printed warning.
 *
 * Pinned shape (unknown extra keys tolerated — logs evolve; the pin is on
 * the load-bearing fields):
 *   { "hook_event_name": "InstructionsLoaded",
 *     "instructions": [ { "path": "...", "reason"?: "...", "loaded"?: true } ] }
 */
import { z } from "zod";

const InstructionSchema = z.looseObject({
  path: z.string().min(1),
  reason: z.string().optional(),
  loaded: z.boolean().optional(),
});

const InstructionsEventSchema = z.looseObject({
  hook_event_name: z.literal("InstructionsLoaded"),
  instructions: z.array(InstructionSchema),
});

export type LoggedInstruction = z.infer<typeof InstructionSchema>;

export type ParsedInstructionsLog =
  | { ok: true; instructions: LoggedInstruction[] }
  | { ok: false; reason: string };

function tryEvent(value: unknown): LoggedInstruction[] | null {
  const parsed = InstructionsEventSchema.safeParse(value);
  return parsed.success ? parsed.data.instructions : null;
}

export function parseInstructionsLog(raw: string): ParsedInstructionsLog {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, reason: "log file is empty" };

  // Whole-file JSON first.
  let whole: unknown;
  let wholeParsed = false;
  try {
    whole = JSON.parse(trimmed);
    wholeParsed = true;
  } catch {
    wholeParsed = false;
  }
  if (wholeParsed) {
    const instructions = tryEvent(whole);
    if (instructions !== null) return { ok: true, instructions };
    if (Array.isArray(whole)) {
      const collected = collectFromEvents(whole);
      if (collected !== null) return collected;
    }
    return {
      ok: false,
      reason: "JSON does not match the pinned InstructionsLoaded event shape",
    };
  }

  // JSONL: one event per line; other events are ignored.
  const lines = trimmed.split("\n").filter((l) => l.trim().length > 0);
  const events: unknown[] = [];
  for (const line of lines) {
    try {
      events.push(JSON.parse(line));
    } catch {
      return { ok: false, reason: "log is neither valid JSON nor valid JSONL" };
    }
  }
  const collected = collectFromEvents(events);
  if (collected !== null) return collected;
  return { ok: false, reason: "no InstructionsLoaded event found in the log" };
}

function collectFromEvents(events: readonly unknown[]): ParsedInstructionsLog | null {
  const instructions: LoggedInstruction[] = [];
  let found = false;
  for (const ev of events) {
    const inst = tryEvent(ev);
    if (inst !== null) {
      found = true;
      instructions.push(...inst);
    }
  }
  return found ? { ok: true, instructions } : null;
}
