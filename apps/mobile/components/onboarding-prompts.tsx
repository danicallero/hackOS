import { usePathname, useRootNavigationState, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useMeContext } from "@/lib/me-context";
import {
  NOTIFICATION_ONBOARDING_PATH,
  shouldPresentNotificationOnboarding,
} from "@/lib/notification-onboarding";
import { setNotificationPermissionGate } from "@/lib/notification-permission-gate";
import {
  isAnswerPath,
  journeySteps,
  markOnboardingHandled,
  ONBOARDING_PATH,
  shouldPresentOnboarding,
} from "@/lib/onboarding-journey";
import { useOnboardingJourney } from "@/lib/use-onboarding-journey";

function useForeground(): boolean {
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => {
    const update = (state: string) => setForeground(state === "active");
    update(AppState.currentState);
    const subscription = AppState.addEventListener("change", update);
    return () => subscription.remove();
  }, []);
  return foreground;
}

/**
 * #933, H4, H59: everything asked on entry is a step of the onboarding journey, an activity
 * offered later included. The email prompt only stands in for a journey that cannot be read.
 */
export function OnboardingPrompts({
  authenticated,
  sessionPending,
}: {
  authenticated: boolean;
  sessionPending: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { me, offline } = useMeContext();
  const navigationState = useRootNavigationState();
  const foreground = useForeground();
  const entitled = authenticated && Boolean(me?.hasEventAccess) && !offline;
  const meId = me?.id;
  const { journey, local } = useOnboardingJourney({ userId: meId, enabled: entitled, foreground });

  const steps = journeySteps(journey === "failed" ? null : journey, me, local);
  const answering = steps.length > 0 && isAnswerPath(pathname);
  useEffect(() => {
    if (answering && meId !== undefined) markOnboardingHandled(meId);
  }, [answering, meId]);
  const journeyRead = journey !== null;
  const asksNotifications = steps.includes("notifications");
  useEffect(() => {
    if (!entitled) return;
    setNotificationPermissionGate(
      !journeyRead ? "unknown" : asksNotifications ? "onboarding" : "free",
    );
  }, [entitled, journeyRead, asksNotifications]);
  const present =
    authenticated &&
    shouldPresentOnboarding({
      me,
      offline,
      navigationReady: Boolean(navigationState?.key),
      sessionPending,
      foreground,
      pathname,
      steps,
    });
  const requestedFrom = useRef<string | null>(null);
  useEffect(() => {
    if (!present || requestedFrom.current === pathname) return;
    requestedFrom.current = pathname;
    router.push(ONBOARDING_PATH);
  }, [pathname, present, router]);
  useEffect(() => {
    if (requestedFrom.current !== pathname) requestedFrom.current = null;
  }, [pathname]);

  return journey === "failed" ? (
    <NotificationOnboardingPrompt authenticated={authenticated} sessionPending={sessionPending} />
  ) : null;
}

/** H51: once per session, never over a scanner. */
function NotificationOnboardingPrompt({
  authenticated,
  sessionPending,
}: {
  authenticated: boolean;
  sessionPending: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { me, offline } = useMeContext();
  const navigationState = useRootNavigationState();
  const base = {
    me,
    offline,
    navigationReady: Boolean(navigationState?.key),
    sessionPending,
    pathname,
  };
  const present =
    authenticated &&
    shouldPresentNotificationOnboarding({
      ...base,
    });
  const requestedFrom = useRef<string | null>(null);

  useEffect(() => {
    if (!present || requestedFrom.current === pathname) return;
    requestedFrom.current = pathname;
    router.push(NOTIFICATION_ONBOARDING_PATH);
  }, [pathname, present, router]);

  useEffect(() => {
    if (requestedFrom.current !== pathname) requestedFrom.current = null;
  }, [pathname]);

  return null;
}
