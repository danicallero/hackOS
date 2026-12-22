/**
 * The closest destination above `pathname` among those the person can open
 * (H55). Only those, so a "Back to …" never leads to another refusal.
 */
export function routeParent<T extends { href: string }>(
  pathname: string,
  destinations: readonly T[],
): T | null {
  let best: T | null = null;
  let bestLength = 0;
  for (const destination of destinations) {
    const path = destination.href.split("?")[0] ?? "";
    if (path.length > bestLength && pathname.startsWith(`${path}/`)) {
      best = destination;
      bestLength = path.length;
    }
  }
  return best;
}
