/**
 * H59: when a pulled card closes, after the momentum projection of Apple's "Designing Fluid
 * Interfaces" (WWDC18 803): judge where the release was heading, not where the finger let go.
 */
const DECELERATION = 0.996;
const MIN_TRAVEL = 40;
const REVERSING = -200;

/** How far a release at `velocity` (pt/s) would still coast. */
function projection(velocity: number) {
  "worklet";
  return ((velocity / 1000) * DECELERATION) / (1 - DECELERATION);
}

export function shouldDismissCard(travel: number, velocity: number, height: number) {
  "worklet";
  if (travel < MIN_TRAVEL || velocity < REVERSING) return false;
  return travel + projection(velocity) > height / 2;
}

/** UIKit's resistance past an edge: follows less the further it is pulled, never past `limit`. */
export function rubberBand(distance: number, limit: number) {
  "worklet";
  return (1 - 1 / ((distance * 0.55) / limit + 1)) * limit;
}
