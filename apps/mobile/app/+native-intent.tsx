import { noteOpenedLink } from "@/lib/launch-destination";
import { liveActivityRedirectPath } from "@/lib/live-activities/model";

/**
 * #966: the H19 deadline Live Activity taps `hackos://project`, which has no screen of its
 * own; My queue lists the team's projects.
 */
const SCREENLESS_LINKS: [RegExp, string][] = [
  [/^(?:hackos:)?\/*project\/?(?:[?#].*)?$/i, "/queue"],
  // The return of a GitHub (H18) or Discord (H43) link: the in-app browser session consumes it on iOS;
  // elsewhere it must not land on an unknown route.
  [/^(?:hackos:)?\/*(?:github|discord)-callback\/?(?:[?#].*)?$/i, "/queue"],
];

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (__DEV__) {
      const sample =
        require("@/lib/live-activities/dev-samples") as typeof import("@/lib/live-activities/dev-samples");
      const handled = sample.handleDevLiveActivityLink(path);
      if (handled) return handled;
    }
    noteOpenedLink(path);
    const trimmed = path.trim();
    for (const [pattern, target] of SCREENLESS_LINKS) if (pattern.test(trimmed)) return target;
    return liveActivityRedirectPath(path) ?? path;
  } catch {
    return path;
  }
}
