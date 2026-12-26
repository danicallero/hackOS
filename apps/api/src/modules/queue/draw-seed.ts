import { createHash } from "node:crypto";
import {
  type DrawInput,
  type DrawResult,
  drawSteps,
  type Random,
  randomFrom,
} from "@hackos/shared/queue-draw";

/** Bump when the same input and seed stop giving the same places. */
export const DRAW_VERSION = 2;

/** H29: over a SHA-256 of the seed, so a draw can be repeated from its audit entry. */
export function seededRandom(seed: string): Random {
  const digest = createHash("sha256").update(seed).digest();
  return randomFrom([
    digest.readInt32LE(0),
    digest.readInt32LE(4),
    digest.readInt32LE(8),
    digest.readInt32LE(12),
  ]);
}

/** The draw in small steps; the last value is the result. */
export const seededDrawSteps = (input: DrawInput, seed: string): Generator<void, DrawResult> =>
  drawSteps(input, seededRandom(seed));
