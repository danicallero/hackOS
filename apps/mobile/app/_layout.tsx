import { EVENTS } from "@hackos/shared/events";
import { useFonts } from "expo-font";
import { type Href, usePathname, useRootNavigationState, useRouter } from "expo-router";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { Stack } from "expo-router/stack";
import * as SplashScreen from "expo-splash-screen";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AppState, InteractionManager, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SignInReveal } from "@/components/sign-in-reveal";
import "react-native-reanimated";

import { AdaptiveFrame } from "@/components/adaptive-frame";
import { AlertHost } from "@/components/alert-host";
import { AppBackGesture } from "@/components/app-back-gesture";
import { ErrorToastHost } from "@/components/error-toast-host";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { MaintenanceScreen } from "@/components/maintenance-screen";
import { PendingRemovalScreen } from "@/components/pending-removal-screen";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SessionState } from "@/components/session-state";
import { UpgradeRequiredScreen } from "@/components/upgrade-required-screen";
import { useColorScheme } from "@/components/useColorScheme";
import { ApiModeProvider, useApiMode } from "@/lib/api-mode";
import { signOut } from "@/lib/auth-client";
import { collectCompanyTagHref, takePendingCompanyTag } from "@/lib/company-tag-link";
import { isSupportedLanguage, LocaleProvider, useLocale } from "@/lib/i18n";
import { useLiveActivities } from "@/lib/live-activities/use-live-activities";
import { useMaintenancePhase } from "@/lib/maintenance";
import { MeProvider, useMeContext } from "@/lib/me-context";
import { canEnterMobileApp, isMobileAccessDenied } from "@/lib/mobile-access";
import {
  glassSheetOptions,
  helpSheetOptions,
  nativeStackScreenOptions,
  sheetPresentation,
  transparentDetailHeaderOptions,
} from "@/lib/navigation";
import { setNfcShield } from "@/lib/nfc-reader";
import {
  NOTIFICATION_ONBOARDING_PATH,
  shouldPresentNotificationOnboarding,
} from "@/lib/notification-onboarding";
import {
  setNotificationPermissionGate,
  useNotificationPermissionGate,
} from "@/lib/notification-permission-gate";
import { setupNotificationListeners } from "@/lib/notifications-setup";
import {
  journeySteps,
  type LocalOnboarding,
  ONBOARDING_PATH,
  type OnboardingJourney,
  readLocalOnboarding,
  readOnboarding,
  shouldPresentOnboarding,
} from "@/lib/onboarding-journey";
import {
  PROFILE_TASKS_PATH,
  promptableProfileTasks,
  shouldPresentProfileTasks,
} from "@/lib/profile-tasks";
import { registerForPushNotifications } from "@/lib/push";
import { useRouterTabBarInsets } from "@/lib/router-tabs-inset";
import { refreshScheduleCache } from "@/lib/schedule";
import { useScheduleBackgroundRefresh } from "@/lib/schedule-background-task";
import { useOrientationPolicy } from "@/lib/screen-orientation";
import { startPersonalEventStream, subscribeToServerEvent } from "@/lib/server-events";
import { sideRegionForInsets } from "@/lib/side-region";
import { canScanActivities, canUseHelpDesk, isOperator } from "@/lib/tabs";
import { useUpgradeRequired } from "@/lib/upgrade-required";
import { useHelperPreparationAccess } from "@/lib/use-helper-preparation-access";
import { useLocalReminders } from "@/lib/use-local-reminders";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { warmWalletCache } from "@/lib/wallet-cache";
import { colors, navigationCanvas, radius, type } from "@/theme";

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from "expo-router";

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  // H22–H26: Android only; keeps system tag dispatch off while the app is open.
  useEffect(() => {
    setNfcShield(true);
    return () => setNfcShield(false);
  }, []);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <LocaleProvider>
        <ApiModeProvider>
          <RootLayoutSession />
          <SignInReveal />
          <ErrorToastHost />
          <AlertHost />
        </ApiModeProvider>
      </LocaleProvider>
    </GestureHandlerRootView>
  );
}

/**
 * An auth-style screen drawn instead of the whole app: the frame and side padding the root Stack's
 * `contentStyle` gives sign-in, which `AuthScreen`'s foldable centering assumes (H4, H55).
 */
function StacklessScreen({ children }: { children: ReactNode }) {
  const sideInsets = useSideInsets();
  return (
    <AdaptiveFrame fill padSides={false}>
      <View
        style={{
          backgroundColor: colors.background,
          flex: 1,
          paddingLeft: sideInsets.left,
          paddingRight: sideInsets.right,
        }}
      >
        {children}
      </View>
    </AdaptiveFrame>
  );
}

function RootLayoutSession() {
  return (
    <MeProvider>
      <RootLayoutSessionContents />
    </MeProvider>
  );
}

function RootLayoutSessionContents() {
  const { me, authenticated, loading, error, offlineEntryAvailable, enterOffline } = useMeContext();
  const { mode } = useApiMode();
  const helperAccess = useHelperPreparationAccess(
    authenticated ? me?.id : undefined,
    me?.hasEventAccess,
  );
  const initialSessionPending = useInitialSessionPending(loading);
  const upgradeRequired = useUpgradeRequired();
  const maintenancePhase = useMaintenancePhase();
  useOrientationPolicy();

  // The API refuses every request from this build (#999); nothing else can work.
  if (upgradeRequired) {
    return (
      <StacklessScreen>
        <UpgradeRequiredScreen />
      </StacklessScreen>
    );
  }
  // A database restore is in progress (#539); the screen resumes the app itself.
  if (maintenancePhase) {
    return (
      <StacklessScreen>
        <MaintenanceScreen phase={maintenancePhase} />
      </StacklessScreen>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <LanguageSync />
      <PushRegistration authenticated={authenticated} />
      <LocalReminders authenticated={authenticated} />
      <LiveActivities authenticated={authenticated} />
      <WalletCacheWarmup authenticated={authenticated} />
      <ScheduleCacheWarmup authenticated={authenticated} />
      <NotificationListeners />
      <MobileAccessGate authenticated={authenticated} helperAccess={helperAccess} />
      <PersonalEventStream authenticated={authenticated} />
      <OnboardingPrompts authenticated={authenticated} sessionPending={initialSessionPending} />
      <PendingCompanyTagResume authenticated={authenticated} />
      <AdaptiveFrame fill={!authenticated} padSides={false}>
        <AppBackGesture>
          <RootLayoutNav
            authenticated={authenticated}
            helperAccess={helperAccess}
            pending={initialSessionPending}
            me={me}
            loading={loading}
            error={error}
            offlineEntryAvailable={offlineEntryAvailable}
            enterOffline={enterOffline}
          />
        </AppBackGesture>
      </AdaptiveFrame>
      {mode === "development" ? <DevelopmentIndicator /> : null}
    </View>
  );
}

/**
 * Hide routing only for the first authoritative profile hydration. Password
 * providers temporarily background the app and can trigger a later profile
 * revalidation; unmounting the auth stack then would discard the credentials
 * iOS is filling.
 */
function useInitialSessionPending(pending: boolean) {
  const hasResolved = useRef(!pending);
  const [elapsed, setElapsed] = useState(false);

  if (!pending) hasResolved.current = true;
  const waitingForInitialSession = pending && !hasResolved.current;

  useEffect(() => {
    if (!waitingForInitialSession) {
      setElapsed(false);
      return;
    }
    const timeout = setTimeout(() => setElapsed(true), 3_000);
    return () => clearTimeout(timeout);
  }, [waitingForInitialSession]);

  return waitingForInitialSession && !elapsed;
}

/** Push-independent queue, wallet and session updates over one personal stream. */
function PersonalEventStream({ authenticated }: { authenticated: boolean }) {
  const { me, refetch } = useMeContext();
  const enabled = authenticated;
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      void refetch();
    }, 150);
  }, [refetch]);
  useEffect(
    () => () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!enabled) return;
    const unsubscribes = [
      EVENTS.USER_SESSION_CHANGED,
      EVENTS.USER_QUEUE_CHANGED,
      EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    ].map((event) =>
      subscribeToServerEvent(event, () => {
        scheduleRefresh();
      }),
    );
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [enabled, scheduleRefresh]);
  useEffect(() => {
    if (!enabled) return;
    return startPersonalEventStream({
      enabled,
      identityKey: me?.id,
      onResync: (context) => {
        // useMe owns the account facts foreground read; the stream recovers its other scoped models (#892).
        if (context.reason !== "foreground") scheduleRefresh();
      },
    });
  }, [enabled, me?.id, scheduleRefresh]);
  return null;
}

/** Keeps the app's language in sync with the signed-in user's H7 preference. */
function LanguageSync() {
  const { me } = useMeContext();
  const { setLanguage } = useLocale();
  useEffect(() => {
    if (me && isSupportedLanguage(me.language)) setLanguage(me.language);
  }, [me, setLanguage]);
  return null;
}

/** Device-local activity reminders for an eligible signed-in user (H51, H59). */
function LocalReminders({ authenticated }: { authenticated: boolean }) {
  const { me } = useMeContext();
  useLocalReminders({ userId: me?.id ?? null, enabled: authenticated && !!me?.hasEventAccess });
  return null;
}

/** Time for the app's opening animation to finish before the system asks for permission. */
const PERMISSION_PROMPT_DELAY_MS = 1800;

/**
 * Best-effort Expo push token registration once an eligible user signs in. A device that
 * already allowed notifications registers at once; one that has not is asked only after the
 * opening animation, and never here while the onboarding journey will ask in its own step.
 */
function PushRegistration({ authenticated }: { authenticated: boolean }) {
  const { me } = useMeContext();
  const gate = useNotificationPermissionGate();
  useEffect(() => {
    if (!authenticated || !me?.hasEventAccess || !me.id || gate === "unknown") return;
    const userId = me.id;
    const register = (prompt: boolean) =>
      registerForPushNotifications(userId, { prompt }).catch(() => {
        // Permission denial and simulators without push must not block the app.
      });
    void register(false);
    if (gate !== "free") return;
    const timer = setTimeout(() => {
      InteractionManager.runAfterInteractions(() => void register(true));
    }, PERMISSION_PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [authenticated, me?.hasEventAccess, me?.id, gate]);
  return null;
}

/** #966: Live Activities (iOS) / Live Updates (Android) for H38 and H25/H26. */
function LiveActivities({ authenticated }: { authenticated: boolean }) {
  const { me } = useMeContext();
  const { language } = useLocale();
  useLiveActivities({
    signedIn: authenticated && Boolean(me?.hasEventAccess),
    userId: me?.id ?? null,
    language,
  });
  return null;
}

/** Persist participant ticket details before a later connection outage (H28). */
function WalletCacheWarmup({ authenticated }: { authenticated: boolean }) {
  const { me } = useMeContext();

  useEffect(() => {
    if (!authenticated || !me?.hasEventAccess) return;
    void warmWalletCache(me.id);
  }, [authenticated, me?.id, me?.hasEventAccess]);

  return null;
}

/** Scan staff keep the latest agenda on device for the offline scanner entry (H23). */
function ScheduleCacheWarmup({ authenticated }: { authenticated: boolean }) {
  const { me, offline, loading, error, viewedEdition } = useMeContext();
  const scanStaff = authenticated && !offline && canScanActivities(me?.capabilities ?? []);
  useScheduleBackgroundRefresh({ me, loading, error, viewedEdition });

  useEffect(() => {
    if (!scanStaff) return;
    void refreshScheduleCache();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshScheduleCache();
    });
    return () => subscription.remove();
  }, [scanStaff]);

  return null;
}

/** Routes queue-notification taps after the native navigator is ready. */
function NotificationListeners() {
  const router = useRouter();
  const { me } = useMeContext();
  const navigationState = useRootNavigationState();
  const isReady = useRef(false);
  const pendingNavigation = useRef(false);
  const pendingHelpRequest = useRef<number | null>(null);
  const navigationReady = Boolean(navigationState?.key);
  const queueRoute = isOperator(me?.capabilities ?? []) ? "/(tabs)/others/queue" : "/(tabs)/queue";
  const queueRouteRef = useRef<Href>(queueRoute);

  isReady.current = navigationReady;
  queueRouteRef.current = queueRoute;

  useEffect(() => {
    if (pendingHelpRequest.current && navigationReady) {
      router.push({
        pathname: "/help-desk/request/[id]",
        params: { id: pendingHelpRequest.current },
      });
      pendingHelpRequest.current = null;
    }
    if (pendingNavigation.current && navigationReady) {
      pendingNavigation.current = false;
      router.push(queueRouteRef.current);
    }
  }, [navigationReady, router]);

  useEffect(
    () =>
      setupNotificationListeners(
        () => {
          if (isReady.current) router.push(queueRouteRef.current);
          else pendingNavigation.current = true;
        },
        (requestId) => {
          if (isReady.current)
            router.push({
              pathname: "/help-desk/request/[id]",
              params: { id: requestId },
            });
          else pendingHelpRequest.current = requestId;
        },
      ),
    [router],
  );

  return null;
}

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
 * One first-entry prompt at a time. The onboarding journey goes first and covers food,
 * attendance and notifications; the older sheets only serve what it does not (a new RSVP
 * offer or email choice later on), and wait until the journey has been read.
 */
function OnboardingPrompts({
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
  const [journey, setJourney] = useState<OnboardingJourney | null | "failed">(null);
  const [local, setLocal] = useState<LocalOnboarding | null>(null);
  const foreground = useForeground();
  const entitled = authenticated && Boolean(me?.hasEventAccess) && !offline;
  const meId = me?.id;

  useEffect(() => {
    if (!entitled || meId === undefined) return;
    let active = true;
    Promise.all([readOnboarding(), readLocalOnboarding(meId)])
      .then(([next, answers]) => {
        if (!active) return;
        setLocal(answers);
        setJourney(next);
      })
      // A failed read never blocks the older sheets: the journey is optional.
      .catch(() => active && setJourney("failed"));
    return () => {
      active = false;
    };
  }, [entitled, meId]);

  const steps = journeySteps(journey === "failed" ? null : journey, me, local);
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

  // Until the journey is read (or while it still has steps) the older sheets stay quiet. The
  // email sheet only stands in for a journey that cannot be read: its step already asked.
  const olderSheets = journey !== null && steps.length === 0;
  if (!olderSheets) return null;
  return (
    <>
      <ProfileTasksPrompt authenticated={authenticated} sessionPending={sessionPending} />
      {journey === "failed" ? (
        <NotificationOnboardingPrompt
          authenticated={authenticated}
          sessionPending={sessionPending}
        />
      ) : null}
    </>
  );
}

/**
 * #933: opens the pending-profile-tasks sheet once per session after a fresh
 * /api/me, deferring while a scanner is open so it never interrupts a scan.
 * The sheet itself records the presentation when it mounts.
 */
function ProfileTasksPrompt({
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
  const present =
    authenticated &&
    shouldPresentProfileTasks({
      me,
      offline,
      navigationReady: Boolean(navigationState?.key),
      sessionPending,
      pathname,
    });
  const tasks = me ? promptableProfileTasks(me).join(",") : "";
  // Only guards the frames between push and the route change, not the session.
  const requestedFrom = useRef<string | null>(null);

  useEffect(() => {
    if (!present || requestedFrom.current === pathname) return;
    requestedFrom.current = pathname;
    router.push({ pathname: PROFILE_TASKS_PATH, params: { tasks } });
  }, [pathname, present, router, tasks]);

  useEffect(() => {
    if (requestedFrom.current !== pathname) requestedFrom.current = null;
  }, [pathname]);

  return null;
}

/**
 * H51: opens the first-run notification channel sheet once per session, after
 * the profile sheet and never over a scanner.
 */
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
      profileTasksPending: shouldPresentProfileTasks(base),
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

/**
 * #935: a company-tag link opened while signed out (`app/s/[code].tsx`) is
 * collected once the account may enter the app.
 */
function PendingCompanyTagResume({ authenticated }: { authenticated: boolean }) {
  const router = useRouter();
  const { me } = useMeContext();
  const navigationState = useRootNavigationState();
  const canEnter = canEnterMobileApp(authenticated, me?.hasEventAccess);
  const ready = Boolean(navigationState?.key);

  useEffect(() => {
    if (!canEnter || !ready || !me) return;
    const code = takePendingCompanyTag();
    if (code) router.replace(collectCompanyTagHref(code, me.capabilities));
  }, [canEnter, ready, me, router]);

  return null;
}

/** Signs ordinary applicants back out before they can enter event-day routes. */
type HelperPreparationAccess = ReturnType<typeof useHelperPreparationAccess>;

function MobileAccessGate({
  authenticated,
  helperAccess,
}: {
  authenticated: boolean;
  helperAccess: HelperPreparationAccess;
}) {
  const { me, loading } = useMeContext();
  const router = useRouter();
  useEffect(() => {
    if (
      !authenticated ||
      loading ||
      !me ||
      me.hasEventAccess ||
      helperAccess.pending ||
      helperAccess.eligible ||
      helperAccess.error ||
      me.accountState === "removal_pending"
    )
      return;
    void signOut().finally(() => {
      router.replace({
        pathname: "/(auth)/sign-in",
        params: { accessDenied: "1" },
      });
    });
  }, [
    authenticated,
    loading,
    me,
    router,
    helperAccess.pending,
    helperAccess.eligible,
    helperAccess.error,
  ]);

  return null;
}

function RootLayoutNav({
  authenticated,
  helperAccess,
  pending,
  me,
  loading,
  error,
  offlineEntryAvailable,
  enterOffline,
}: {
  authenticated: boolean;
  helperAccess: HelperPreparationAccess;
  pending: boolean;
  me: ReturnType<typeof useMeContext>["me"];
  loading: boolean;
  error: Error | null;
  offlineEntryAvailable: boolean;
  enterOffline: () => Promise<void>;
}) {
  const colorScheme = useColorScheme();
  const { t } = useLocale();
  const safeInsets = useSideInsets();
  const { refetch } = useMeContext();
  const showRestoringSession = useDelayedVisibility(!me && loading, 500);
  const canEnterApp = canEnterMobileApp(authenticated, me?.hasEventAccess);
  // One page color for every screen: the navigation theme canvas is a fixed black, so a screen
  // that paints nothing itself would show it (pitch black on Mac and iPad) beside the grouped page.
  const page = { backgroundColor: colors.background };
  const sidePadding = { ...page, paddingLeft: safeInsets.left, paddingRight: safeInsets.right };
  const capabilities = me?.capabilities ?? [];
  const largeTitle = { headerLargeTitle: true, headerShown: true } as const;
  const compactTitle = {
    headerShown: true,
    headerShadowVisible: false,
    headerTransparent: process.env.EXPO_OS === "ios",
  } as const;
  const scannerDirectory = {
    ...largeTitle,
    headerShown: isRealLiquidGlassAvailable(),
    headerTransparent: true,
    headerShadowVisible: false,
    title: t("scannerPeople"),
  } as const;
  const noSidePadding = { ...page, paddingLeft: 0, paddingRight: 0 };
  // An Account page drawn on its onboarding step's wash (`WashPage`): Back alone, light, in the bar.
  const washPageOptions = {
    ...transparentDetailHeaderOptions,
    contentStyle: noSidePadding,
    headerTintColor: colors.onBackdrop,
  };
  // Help desk pickers are the activity creator's glass sheet: the wash shows the page through.
  const helpGlassSheetOptions = glassSheetOptions(noSidePadding);
  // A profile's wash runs under the side column; its scroll view keeps the content clear of it.
  const profileOptions = { ...transparentDetailHeaderOptions, contentStyle: noSidePadding };
  // Onboarding is a step of its own, not a card to swipe away: only its actions leave it.
  const onboardingOptions = {
    contentStyle: noSidePadding,
    gestureEnabled: false,
    headerShown: false,
    presentation: "fullScreenModal",
  } as const;

  // Keep one navigator in charge of session transitions. Protected screens
  // are removed from navigation history when their guard changes, so signing
  // out cannot leave a stale tabs route underneath (or add a second sign-in
  // route while a nested redirect is already running).
  if (pending) return null;

  // Keep a profile restore recoverable when /api/me is temporarily unavailable
  // instead of rendering an auth stack before the session has been disproved.
  if (!me && (loading || error)) {
    // Most profile restores complete in a fraction of a second. Keep the
    // neutral app surface during that grace period instead of flashing a
    // transient status screen between the splash screen and the app.
    if (loading && !showRestoringSession) {
      return <View style={{ backgroundColor: colors.background, flex: 1 }} />;
    }
    return (
      <View style={[{ flex: 1 }, sidePadding]}>
        <SessionState
          loading={loading}
          offlineAvailable={offlineEntryAvailable}
          onContinueOffline={() => void enterOffline()}
          onRetry={() => void refetch()}
        />
      </View>
    );
  }

  if (me?.accountState === "removal_pending" && me.removal) {
    return (
      <View style={[{ flex: 1 }, sidePadding]}>
        <PendingRemovalScreen
          removal={me.removal}
          onRefresh={async () => {
            await refetch();
          }}
          refreshError={error}
        />
      </View>
    );
  }

  // Access is part of the navigation guard, not just an asynchronous sign-out
  // side effect. This prevents an ineligible account from mounting any event
  // screen during the frame(s) before MobileAccessGate revokes its session.
  if (isMobileAccessDenied(authenticated, me?.hasEventAccess) && !helperAccess.eligible) {
    if (helperAccess.error)
      return <RequestFeedback error={helperAccess.error} onRetry={helperAccess.retry} />;
    return <View style={{ backgroundColor: colors.background, flex: 1 }} />;
  }

  return (
    <ThemeProvider
      value={{
        ...(colorScheme === "dark" ? DarkTheme : DefaultTheme),
        colors: {
          ...(colorScheme === "dark" ? DarkTheme.colors : DefaultTheme.colors),
          background: navigationCanvas[colorScheme === "dark" ? "dark" : "light"],
        },
      }}
    >
      <Stack
        screenOptions={{
          ...nativeStackScreenOptions,
          // Foreground content stays clear of the side the system reserves on a foldable
          // iPhone (asymmetric insets). The tab layout and native sheets handle their own.
          contentStyle: sidePadding,
        }}
      >
        <Stack.Protected guard={!authenticated}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={canEnterApp}>
          <Stack.Screen
            name="(tabs)"
            // The tab layout pads its own content so its bar can use the side column.
            options={{ contentStyle: noSidePadding, headerShown: false }}
          />
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen
            name="others/rsvps"
            // The page draws its own title on the onboarding's wash; the bar keeps only Back.
            options={washPageOptions}
          />
          {/* As the RSVP page: their own title on the onboarding step's wash, Back alone in the bar. */}
          <Stack.Screen name="others/notification-settings/index" options={washPageOptions} />
          <Stack.Screen name="others/notification-settings/[category]" options={washPageOptions} />
          <Stack.Screen
            name="others/notification-settings/live-activities"
            options={washPageOptions}
          />
          <Stack.Screen name="others/reminders/[kind]" options={washPageOptions} />
          <Stack.Screen
            name="others/announcements"
            options={{ ...largeTitle, title: t("notificationsAnnouncements") }}
          />
          <Stack.Screen
            name="others/statistics"
            options={{ ...largeTitle, title: t("accountStatistics") }}
          />
          <Stack.Screen name="others/stands" options={{ ...largeTitle, title: t("standsTitle") }} />
          <Stack.Screen name="others/stand/[id]" options={{ ...largeTitle, title: "" }} />
          <Stack.Screen
            name="others/sync-queue"
            options={{ ...largeTitle, title: t("scannerSyncQueueTitle") }}
          />
          <Stack.Screen
            name="others/storage"
            options={{ ...largeTitle, title: t("storageTitle") }}
          />
          <Stack.Screen
            name="others/legal"
            options={{ ...largeTitle, title: t("accountLegalTitle") }}
          />
          <Stack.Screen
            name="others/licenses/index"
            options={{ ...compactTitle, title: t("legalLicenses") }}
          />
          <Stack.Screen name="others/licenses/[name]" options={compactTitle} />
          <Stack.Screen
            name="others/delete-account"
            options={{ ...compactTitle, title: t("accountDeleteSection") }}
          />
          <Stack.Screen name="others/person/[id]" options={profileOptions} />
          <Stack.Screen name="others/person/presence/[id]" options={profileOptions} />
          <Stack.Protected guard={canUseHelpDesk(capabilities)}>
            <Stack.Screen name="help-desk/request/[id]" options={compactTitle} />
            <Stack.Screen name="help-desk/helper/[id]" options={profileOptions} />
            <Stack.Screen name="help-desk/requester/[id]" options={profileOptions} />
            <Stack.Screen
              name="help-desk/new-request"
              options={{
                // The creator is a card that animates and drags itself, as form-screen.
                animation: "none",
                contentStyle: [noSidePadding, { backgroundColor: "transparent" }],
                gestureEnabled: false,
                headerShown: false,
                presentation: "transparentModal",
              }}
            />
          </Stack.Protected>
          <Stack.Protected guard={canScanActivities(capabilities)}>
            <Stack.Screen name="activities/people/index" options={scannerDirectory} />
            <Stack.Screen name="activities/person/[id]" options={profileOptions} />
            <Stack.Screen name="activities/person/presence/[id]" options={profileOptions} />
          </Stack.Protected>
          <Stack.Protected guard={isOperator(capabilities)}>
            <Stack.Screen name="scan/people/index" options={scannerDirectory} />
            <Stack.Screen name="scan/person/[id]" options={profileOptions} />
            <Stack.Screen name="scan/person/presence/[id]" options={profileOptions} />
          </Stack.Protected>
          <Stack.Screen
            name="projects"
            // Its own Stack pads its content, leaving the native bars the side column.
            options={{ contentStyle: noSidePadding, headerShown: false }}
          />
          <Stack.Screen
            name="schedule/[id]"
            // Like a profile: the wash and mark run under the side column, the screen pads its content.
            options={profileOptions}
          />
          <Stack.Screen
            name="people/[id]"
            options={{
              // #935 directory profile: Android draws its own back button;
              // iOS uses the transparent native header of the other detail
              // screens, so no band ever covers the centered avatar.
              ...profileOptions,
              headerShown: process.env.EXPO_OS === "ios",
            }}
          />
          <Stack.Screen
            name="companies/[id]"
            options={{
              // Hero over a transparent native header; the name joins the bar on scroll.
              ...profileOptions,
              headerShown: process.env.EXPO_OS === "ios",
            }}
          />
          <Stack.Screen
            name="profile-tasks"
            options={{ contentStyle: noSidePadding, headerShown: false, ...sheetPresentation }}
          />
          <Stack.Screen name="onboarding" options={onboardingOptions} />
          <Stack.Screen name="notification-onboarding" options={onboardingOptions} />
          <Stack.Screen
            name="form-sheet"
            options={{
              ...helpSheetOptions,
              contentStyle: noSidePadding,
              headerBackVisible: false,
              headerShown: isRealLiquidGlassAvailable(),
            }}
          />
          <Stack.Screen
            name="glass-sheet"
            options={{
              // Liquid Glass shows only while the content paints no background of its own.
              contentStyle: [
                noSidePadding,
                isRealLiquidGlassAvailable() ? { backgroundColor: "transparent" } : null,
              ],
              // The content draws its own soft blur; a native bar paints a hard-edged slab.
              headerShown: false,
              presentation: "formSheet",
              sheetAllowedDetents: [0.6, 0.95],
              sheetGrabberVisible: true,
            }}
          />
          <Stack.Screen
            name="form-screen"
            options={{
              // The content is a card that animates and drags itself over the page below.
              animation: "none",
              contentStyle: [noSidePadding, { backgroundColor: "transparent" }],
              gestureEnabled: false,
              headerShown: false,
              presentation: "transparentModal",
            }}
          />
          <Stack.Screen
            name="networking-profile"
            options={{
              contentStyle: noSidePadding,
              headerShown: false,
              presentation: "fullScreenModal",
            }}
          />
        </Stack.Protected>
        <Stack.Protected guard={authenticated && (canEnterApp || helperAccess.eligible)}>
          <Stack.Screen name="helper-profile" options={{ headerShown: true }} />
          <Stack.Screen name="help-challenges" options={helpGlassSheetOptions} />
          <Stack.Screen name="help-topics" options={helpGlassSheetOptions} />
          <Stack.Screen name="help-helper-challenges" options={helpGlassSheetOptions} />
        </Stack.Protected>
        {/* #935 company-tag links resolve for any session state. */}
        <Stack.Screen name="s/[code]" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}

/** The smallest top inset of a Dynamic Island iPhone; a notch stops at 50. */
const DYNAMIC_ISLAND_TOP_INSET = 54;

/** A persistent, non-interactive safety cue whenever requests target development. */
function DevelopmentIndicator() {
  const insets = useSafeAreaInsets();
  const tabBarInsets = useRouterTabBarInsets();
  // Outside the frame that provides the side region, so derived from the insets.
  const sideInsets = useSideInsets();
  const sideRegion = sideRegionForInsets(sideInsets);
  const indicatorHeight = type.caption.lineHeight + 4;
  // Only a Dynamic Island leaves a free band under the status icons. A notch,
  // a plain status bar and Android's bar are all filled to their bottom edge.
  const topSafeAreaHasRoom =
    process.env.EXPO_OS === "ios" && insets.top >= DYNAMIC_ISLAND_TOP_INSET;
  // The Duo's side column holds the camera: the pill sits beside it, in the free strip above the controls.
  const besideCamera = sideRegion.edge;
  const useBottomCorner = !besideCamera && !topSafeAreaHasRoom;
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel="Development server active"
      style={{
        alignItems: "center",
        backgroundColor: "#d70015",
        borderCurve: "continuous",
        borderRadius: radius.full,
        paddingHorizontal: 9,
        paddingVertical: 2,
        position: "absolute",
        // Under the status icons it stays clear of every header control; without
        // that band it sits above the tabs instead.
        ...(useBottomCorner
          ? { bottom: tabBarInsets.contentBottomInset + 4, left: 12 }
          : {
              right: besideCamera ? 4 : sideInsets.right + 12,
              ...(besideCamera ? { bottom: 8 } : { top: insets.top - indicatorHeight - 4 }),
            }),
        zIndex: 10,
      }}
    >
      <Text
        style={{
          color: "#ffffff",
          fontSize: type.caption.fontSize,
          fontWeight: "700",
          letterSpacing: 0.5,
        }}
      >
        {/* Safe-area sides, to read what a foldable pose reports (Split View, outer display). */}
        {`DEV ${Math.round(sideInsets.left)}|${Math.round(sideInsets.right)}`}
      </Text>
    </View>
  );
}

function useDelayedVisibility(active: boolean, delayMs: number) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timeout = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timeout);
  }, [active, delayMs]);

  return visible;
}
