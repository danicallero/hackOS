import { registerSignOutListener } from "./sign-out-events";

/**
 * H4: whether a link or a notification brought the person somewhere specific. The onboarding
 * journey then waits for the next plain opening. Signing out ends that visit.
 */
let openedSomewhere = false;
registerSignOutListener(() => {
  openedSomewhere = false;
});

/** System links that name no screen: the bare app, the dev client and the return of a linked account. */
const NOT_A_DESTINATION =
  /^(?:$|expo-development-client(?:\/|$)|(?:github|discord)-callback(?:\/|$))/i;

export function isDestinationLink(link: string): boolean {
  const [address = ""] = link.trim().split(/[?#]/, 1);
  const route = address
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^[a-z][a-z\d+.-]*:/i, "")
    .replace(/^\/+/, "");
  return !NOT_A_DESTINATION.test(route);
}

export function noteOpenedLink(link: string): void {
  if (isDestinationLink(link)) openedSomewhere = true;
}

export function noteOpenedNotification(): void {
  openedSomewhere = true;
}

export function openedAtDestination(): boolean {
  return openedSomewhere;
}

/** Test seam: start over as a new process would. */
export function resetLaunchDestination(): void {
  openedSomewhere = false;
}
