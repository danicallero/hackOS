import type { OnboardingStatus, OnboardingStep } from "@hackos/shared/onboarding";
import { withRequestTimeout } from "@hackos/shared/request-timeout";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, BackHandler, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInLeft, FadeInRight, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AuthLink } from "@/components/auth-ui";
import { DietaryFields } from "@/components/dietary-fields";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { BACKDROP_INK, InkContext, useInk } from "@/components/form-ink";
import { KeyboardRoomView } from "@/components/keyboard-room-view";
import { KindOrderList } from "@/components/live-activity-kinds-screen";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { categoryTitle } from "@/components/notification-settings-screen";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { SideBleed, useScrollBleed } from "@/components/side-bleed";
import { SortableScrollLock } from "@/components/sortable-list";
import { StepNavigationRow } from "@/components/step-navigation-row";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { ApiError, apiFetch } from "@/lib/api";
import { BRAND_EVENT_LOCKUP } from "@/lib/brand-artwork";
import {
  type DietaryDraft,
  dietaryDraftFromMe,
  isDietaryAnswered,
  saveDietary,
} from "@/lib/dietary";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useLiveActivitiesSetting } from "@/lib/live-activities/use-live-activities-setting";
import { useLiveActivityKinds } from "@/lib/live-activities/use-live-activity-kinds";
import { useMeContext } from "@/lib/me-context";
import { publishMentorProfile } from "@/lib/mentor-profile";
import {
  draftFromProfile,
  fetchNetworkingProfile,
  NETWORKING_PROFILE_PATH,
  saveNetworkingProfile,
} from "@/lib/networking-profile";
import { emitNotificationPreferenceChange } from "@/lib/notification-events";
import {
  completeNotificationOnboarding,
  ONBOARDING_CATEGORIES,
  onboardingEmailDraft,
  onboardingEmailLocked,
} from "@/lib/notification-onboarding";
import { markDeviceStep } from "@/lib/onboarding-device";
import {
  attendsAsParticipant,
  decideStep,
  type JourneyStep,
  journeySteps,
  markOnboardingHandled,
  readLocalOnboarding,
  readOnboarding,
} from "@/lib/onboarding-journey";
import { notificationPermission, registerForPushNotifications } from "@/lib/push";
import { unansweredRsvps, useRsvps } from "@/lib/rsvps";
import { toError } from "@/lib/to-error";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";
import { useEndAboveKeyboard, useKeyboardOpen } from "@/lib/use-keyboard-open";
import { useNotificationPreferences } from "@/lib/use-notification-preferences";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const TITLES: Record<JourneyStep, MessageKey> = {
  dietary: "onboardingStepDietary",
  dietary_review: "onboardingStepDietaryReview",
  networking: "onboardingStepNetworking",
  mentor_profile: "onboardingStepMentor",
  rsvp: "onboardingStepRsvp",
  notifications: "onboardingStepNotifications",
};
const BLURBS: Record<JourneyStep, MessageKey> = {
  dietary: "onboardingDescDietary",
  dietary_review: "onboardingDescDietaryReview",
  networking: "onboardingDescNetworking",
  mentor_profile: "onboardingDescMentor",
  rsvp: "onboardingDescRsvp",
  notifications: "onboardingDescNotifications",
};
const ICONS: Record<JourneyStep, SymbolViewProps["name"]> = {
  dietary: "fork.knife",
  dietary_review: "fork.knife",
  networking: "person.2",
  mentor_profile: "hand.raised",
  rsvp: "calendar.badge.checkmark",
  notifications: "bell",
};

const WASH: Record<JourneyStep, string> = {
  dietary: "meal",
  dietary_review: "meal",
  networking: "workshop",
  mentor_profile: "games",
  rsvp: "ceremony",
  notifications: "deadline",
};

/**
 * The server decides which steps are open; each answer persists, and leaving only postpones the
 * rest.
 */
export default function OnboardingJourneyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const { me, refetch } = useMeContext();
  const [queue, setQueue] = useState<JourneyStep[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  // H61: accepted mentors are not offered a way to turn mentoring down.
  const [mentorOptOut, setMentorOptOut] = useState(false);
  // Only what the server still lets the person put off offers "Remind me later".
  const [deferrable, setDeferrable] = useState<ReadonlySet<OnboardingStep>>(new Set());
  // -1 is the intro; the queue is fixed at entry so answered steps do not shift the progress.
  const [index, setIndex] = useState(-1);
  const [dragging, setDragging] = useState(false);
  const meId = me?.id;
  // Steps already answered in this visit: going back to one must not decide it again.
  const decided = useRef(new Map<OnboardingStep, OnboardingStatus>()).current;

  const load = useCallback(async () => {
    setError(null);
    try {
      if (!me) return;
      const [journey, local] = await Promise.all([readOnboarding(), readLocalOnboarding(me.id)]);
      // The server takes one decision per step: what it already closed is not decided again.
      for (const item of journey.steps) {
        if (item.status !== "pending" && item.status !== "deferred")
          decided.set(item.step, item.status);
      }
      setMentorOptOut(
        journey.steps.some(
          (item) => item.step === "mentor_profile" && item.actions.includes("decline"),
        ),
      );
      setDeferrable(
        new Set(
          journey.steps.filter((item) => item.actions.includes("defer")).map((item) => item.step),
        ),
      );
      setQueue(journeySteps(journey, me, local));
    } catch (cause) {
      setError(toError(cause));
    }
  }, [me, decided]);

  useEffect(() => {
    if (meId !== undefined) markOnboardingHandled(meId);
  }, [meId]);
  // Android's back would dismiss what the swipe cannot.
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => back.remove();
    }, []),
  );
  const loaded = useRef(false);
  useEffect(() => {
    if (me && !loaded.current) {
      loaded.current = true;
      void load();
    }
  }, [me, load]);

  const step = queue && index >= 0 ? (queue[index] ?? null) : null;
  const data = useStepData(queue, step);
  const [phaseFraction, setPhaseFraction] = useState<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each step starts its bar over.
  useEffect(() => setPhaseFraction(null), [step]);
  const [forward, setForward] = useState(true);

  function finish() {
    router.back();
    // After the dismissal: a new profile mid-slide re-renders the screen being dismissed.
    setTimeout(() => void refetch(), 600);
  }

  function next() {
    if (!queue) return;
    void haptic("light");
    if (index + 1 >= queue.length) finish();
    else {
      setForward(true);
      setIndex(index + 1);
    }
  }

  const wash = step ? WASH[step] : "talk";
  const page = {
    wash,
    dragging,
    decided,
    deferrable,
    mentorOptOut,
    data,
    forward,
    back: step
      ? () => {
          setForward(false);
          setIndex(index - 1);
        }
      : undefined,
    symbol: step ? ICONS[step] : ("sparkles" as const),
    title: step ? t(TITLES[step]) : t("onboardingTitle"),
    progress:
      step && queue ? (
        <Progress count={queue.length} index={index} fraction={phaseFraction ?? 1} />
      ) : null,
  };

  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <StatusBar style="light" />
      <SideBleed>
        <Animated.View
          key={wash}
          entering={FadeIn.duration(450)}
          exiting={FadeOut.delay(450)}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        >
          <ActivityBackdrop dark type={wash} vivid />
        </Animated.View>
      </SideBleed>
      <TopEdgeBlur
        dark
        height={insets.top + space.sm}
        backdrop={<ActivityBackdrop dark type={wash} vivid />}
      />
      <InkContext.Provider value={BACKDROP_INK}>
        <SortableScrollLock.Provider value={setDragging}>
          <PageContext.Provider value={page}>
            <PhaseFractionContext.Provider value={setPhaseFraction}>
              {!queue ? (
                <StepPage actions={<Dock later={{ onPress: () => router.back() }} />}>
                  <RequestFeedback loading={!error} error={error} onRetry={() => void load()} />
                </StepPage>
              ) : step ? (
                <StepBody key={step} step={step} onDone={next} onLeave={() => router.back()} />
              ) : (
                <Intro
                  steps={queue}
                  onStart={() => (queue.length ? setIndex(0) : router.back())}
                  onLater={() => router.back()}
                />
              )}
            </PhaseFractionContext.Provider>
          </PageContext.Provider>
        </SortableScrollLock.Provider>
      </InkContext.Provider>
    </View>
  );
}

const PhaseFractionContext = createContext<(fraction: number | null) => void>(() => {});

const PageContext = createContext<{
  wash: string;
  mentorOptOut: boolean;
  deferrable: ReadonlySet<OnboardingStep>;
  dragging: boolean;
  decided: Map<OnboardingStep, OnboardingStatus>;
  data: StepData;
  forward: boolean;
  back: (() => void) | undefined;
  symbol: SymbolViewProps["name"];
  title: string;
  progress: ReactNode;
} | null>(null);

interface DockAction {
  label: string;
  consequence?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}

type StepData = ReturnType<typeof useStepData>;

/** How long the notifications step waits for the phone to register before it goes on without it. */
const REGISTRATION_WAIT_MS = 5000;

/** What the steps need is read as soon as the queue is known, so a step arrives filled in. */
function useStepData(queue: JourneyStep[] | null, step: JourneyStep | null) {
  const { me } = useMeContext();
  const meId = me?.id;
  const wants = (name: JourneyStep) => queue?.includes(name) ?? false;
  const catalog = useFoodIntolerances(wants("dietary") || wants("dietary_review"));
  const rsvps = useRsvps(wants("rsvp") ? (meId ?? null) : null);
  const preferences = useNotificationPreferences();
  const [deviceChecked, setDeviceChecked] = useState(false);
  const [pushAllowed, setPushAllowed] = useState(false);
  const [checking, setChecking] = useState(false);
  const loadPreferences = preferences.load;
  const asksNotifications = wants("notifications");
  const onNotifications = step === "notifications";
  // Email defaults and the queue lock depend on this device being registered, so register first.
  // Registering may prompt for permission, which waits for the step that explains it.
  const checkDevice = useCallback(async () => {
    if (meId === undefined) return;
    setChecking(true);
    let allowed = false;
    const register = async () => {
      allowed = (await notificationPermission({ prompt: onNotifications })).status === "granted";
      if (!allowed) return;
      await withRequestTimeout(REGISTRATION_WAIT_MS, null, () =>
        registerForPushNotifications(meId),
      );
    };
    // A read already under way may predate the registration, so let it end and read again.
    await Promise.all([register().catch(() => undefined), loadPreferences()]);
    if (onNotifications || allowed) {
      setPushAllowed(allowed);
      await loadPreferences();
      setDeviceChecked(true);
    }
    setChecking(false);
  }, [meId, onNotifications, loadPreferences]);
  useEffect(() => {
    if (asksNotifications) void checkDevice();
  }, [asksNotifications, checkDevice]);
  // Back from the system settings, where a refused permission is changed.
  const refused = onNotifications && deviceChecked && !pushAllowed;
  useEffect(() => {
    if (!refused) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void checkDevice();
    });
    return () => subscription.remove();
  }, [refused, checkDevice]);
  return { catalog, rsvps, preferences, deviceChecked, checking, pushAllowed, checkDevice };
}

/** Disabled until the step can be finished; the postpone link hides while typing. */
function Dock({
  primary,
  secondary,
  later,
  onBack,
  children,
}: {
  primary?: DockAction;
  secondary?: DockAction;
  later?: Pick<DockAction, "onPress" | "disabled">;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const page = useContext(PageContext);
  const back = onBack ?? page?.back;
  const typing = useKeyboardOpen();
  return (
    <View style={{ gap: space.xs }}>
      {children}
      {later && !typing ? <AuthLink role="button" label={t("onboardingLater")} {...later} /> : null}
      {primary && page ? (
        <StepNavigationRow
          secondary={secondary}
          back={back ? { label: t("back"), onPress: back } : undefined}
          primary={primary}
        />
      ) : null}
    </View>
  );
}

function ChoiceCard({
  label,
  consequence,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  consequence?: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const ink = selected ? colors.onBackdropInverse : colors.onBackdrop;
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityHint={consequence}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      feedback="scale"
      haptic="light"
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: selected ? colors.onBackdrop : colors.onBackdropCard,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexDirection: "row",
        gap: space.md,
        minHeight: 54,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ ...type.subhead, color: ink, fontWeight: "600" }}>{label}</Text>
        {consequence ? (
          <Text
            style={{
              ...type.footnote,
              color: selected ? colors.onBackdropInverse : BACKDROP_INK.secondaryLabel,
            }}
          >
            {consequence}
          </Text>
        ) : null}
      </View>
      <SymbolView
        accessible={false}
        name={selected ? "checkmark.circle.fill" : "circle"}
        size={22}
        tintColor={ink}
      />
    </PressableFeedback>
  );
}

function Choices({ children }: { children: ReactNode }) {
  return (
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {children}
    </View>
  );
}

function Lead({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return (
    <Text selectable style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
      {t(text)}
    </Text>
  );
}

function StepPage({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  const page = useContext(PageContext);
  const readable = useParticipantLayout("form", true);
  const bleed = useScrollBleed();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const onLayout = useEndAboveKeyboard(scroll);
  const [dockHeight, setDockHeight] = useState(0);
  if (!page) return null;
  return (
    <KeyboardRoomView rest={Math.max(space.lg, insets.bottom) - space.sm} style={{ flex: 1 }}>
      {/* Absolute children ignore the keyboard padding, so the dock hangs from a view that shrinks. */}
      <View style={{ flex: 1 }}>
        <ScrollView
          testID="onboarding-step"
          ref={scroll}
          onLayout={onLayout}
          scrollEnabled={!page.dragging}
          alwaysBounceVertical={false}
          contentInsetAdjustmentBehavior="never"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          style={bleed.scroll}
          contentContainerStyle={{
            gap: space.xxl,
            ...bleed.column(readable.content),
            paddingBottom: dockClearance(dockHeight),
            paddingTop: insets.top + space.lg,
          }}
        >
          <DriftingSymbol name={page.symbol} top={insets.top + 8} />
          <EventLockup />
          <Animated.View
            entering={(page.forward ? FadeInRight : FadeInLeft).duration(320)}
            style={{ gap: space.xxl }}
          >
            <Text
              testID="onboarding-title"
              accessibilityRole="header"
              selectable
              dynamicTypeRamp="largeTitle"
              style={{
                color: colors.onBackdrop,
                fontSize: type.largeTitle.fontSize,
                fontWeight: "700",
              }}
            >
              {page.title}
            </Text>
            {page.progress}
            {children}
          </Animated.View>
        </ScrollView>
        <FloatingDock
          wash={page.wash}
          height={dockHeight}
          onHeight={setDockHeight}
          style={{
            ...readable.content,
            gap: space.xs,
            paddingBottom: space.sm,
            paddingTop: space.sm,
          }}
        >
          {actions}
        </FloatingDock>
      </View>
    </KeyboardRoomView>
  );
}

function EventLockup() {
  const { source, width, height, label } = BRAND_EVENT_LOCKUP;
  const tall = 32;
  return (
    <Image
      accessibilityLabel={label}
      accessible
      contentFit="contain"
      source={source}
      style={{ height: tall, width: (tall * width) / height }}
      tintColor={colors.onBackdrop as string}
    />
  );
}

function Progress({ count, index, fraction }: { count: number; index: number; fraction: number }) {
  const { t } = useLocale();
  return (
    <View
      accessibilityLabel={t("onboardingStepOf", { n: String(index + 1), total: String(count) })}
      accessible
      style={{ flexDirection: "row", gap: space.sm }}
    >
      {Array.from({ length: count }, (_, position) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length segments, no reordering.
          key={position}
          style={{
            backgroundColor: colors.onBackdropSeparator,
            borderRadius: radius.full,
            flex: 1,
            height: 5,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              backgroundColor: colors.onBackdrop,
              height: 5,
              width: `${position < index ? 100 : position === index ? fraction * 100 : 0}%`,
            }}
          />
        </View>
      ))}
    </View>
  );
}

function Intro({
  steps,
  onStart,
  onLater,
}: {
  steps: JourneyStep[];
  onStart: () => void;
  onLater: () => void;
}) {
  const { t } = useLocale();
  return (
    <StepPage
      actions={
        <Dock
          primary={{ label: t("onboardingStart"), onPress: onStart }}
          later={{ onPress: onLater }}
        />
      }
    >
      <Points>
        {steps.map((item) => (
          <PointRow key={item} icon={ICONS[item]} title={t(TITLES[item])} body={t(BLURBS[item])} />
        ))}
      </Points>
    </StepPage>
  );
}

function PointRow({
  icon,
  title,
  body,
}: {
  icon: SymbolViewProps["name"];
  title: string;
  body: string;
}) {
  return (
    <View style={{ flexDirection: "row", gap: space.lg }}>
      <View style={{ alignItems: "center", paddingTop: 2, width: 30 }}>
        <SymbolView name={icon} tintColor={colors.onBackdrop} size={24} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          selectable
          style={{ color: colors.onBackdrop, fontSize: type.body.fontSize, fontWeight: "600" }}
        >
          {title}
        </Text>
        <Text
          selectable
          style={{ color: BACKDROP_INK.secondaryLabel, fontSize: type.subhead.fontSize }}
        >
          {body}
        </Text>
      </View>
    </View>
  );
}

function Points({ children }: { children: ReactNode }) {
  const ink = useInk();
  return (
    <View
      style={{
        backgroundColor: ink.glass,
        borderCurve: "continuous",
        borderRadius: radius.container,
        gap: space.xl,
        padding: space.xl,
      }}
    >
      {children}
    </View>
  );
}

function Why({
  points,
  choices,
  actions,
}: {
  points: { icon: SymbolViewProps["name"]; title: MessageKey; body: MessageKey }[];
  choices: ReactNode;
  actions: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <StepPage actions={actions}>
      <Points>
        {points.map((point) => (
          <PointRow
            key={point.title}
            icon={point.icon}
            title={t(point.title)}
            body={t(point.body)}
          />
        ))}
      </Points>
      <Choices>{choices}</Choices>
    </StepPage>
  );
}

type StepProps = { step: JourneyStep; onDone: () => void; onLeave: () => void };

function StepBody({ step, onDone, onLeave }: StepProps) {
  // Each step is its own component, so leaving and returning keeps no stale drafts.
  switch (step) {
    case "dietary":
      return <DietaryStep onDone={onDone} />;
    case "dietary_review":
      return <DietaryReviewStep onDone={onDone} />;
    case "networking":
      return <NetworkingStep onDone={onDone} />;
    case "mentor_profile":
      return <MentorStep onDone={onDone} />;
    case "rsvp":
      return <RsvpStep onDone={onDone} onLeave={onLeave} />;
    case "notifications":
      return <NotificationsStep onDone={onDone} onLeave={onLeave} />;
    default:
      return <Intro steps={[]} onStart={onLeave} onLater={onLeave} />;
  }
}

const ANSWERED = { complete: "completed", skip: "skipped", decline: "declined" } as const;

/** A closed step takes only a change of mind. */
function changesAnswer(answered: OnboardingStatus | undefined, action: keyof typeof ANSWERED) {
  if (!answered) return true;
  return action !== "skip" && answered !== ANSWERED[action];
}

/** Already decided elsewhere (409), or switched off meanwhile (404): nothing left to ask, move on. */
async function decideOnce(...decision: Parameters<typeof decideStep>) {
  try {
    await decideStep(...decision);
  } catch (cause) {
    if (!(cause instanceof ApiError && (cause.status === 409 || cause.status === 404))) throw cause;
  }
}

function useDecide(step: OnboardingStep, onDone: () => void) {
  const { me } = useMeContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const page = useContext(PageContext);
  const decided = page?.decided;
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
      onDone();
    } catch (cause) {
      setError(toError(cause));
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    run,
    exit: page?.deferrable.has(step)
      ? {
          disabled: busy,
          onPress: () =>
            void run(async () => {
              if (!decided?.has(step)) await decideOnce(step, "defer");
            }),
        }
      : undefined,
    answer: (action: "complete" | "skip" | "decline", before?: () => Promise<unknown>) =>
      run(async () => {
        await before?.();
        const answered = decided?.get(step);
        if (changesAnswer(answered, action)) await decideOnce(step, action);
        decided?.set(step, ANSWERED[action]);
        if (!me) return;
        if (step === "notifications") await markDeviceStep(me.id, "notifications");
        // Just entered here: nothing to read back.
        if (step === "dietary") await markDeviceStep(me.id, "dietary_review");
      }),
  };
}

function Failure({ error }: { error: Error | null }) {
  return error ? <RequestFeedback error={error} /> : null;
}

/** Without the list, someone with intolerances could not mark theirs or see what they said. */
function CatalogFeedback() {
  const catalog = useContext(PageContext)?.data.catalog;
  if (!catalog || catalog.intolerances.length > 0) return null;
  return (
    <RequestFeedback
      loading={catalog.loading}
      error={catalog.error}
      onRetry={() => void catalog.reload()}
    />
  );
}

function DietaryStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me, refetch } = useMeContext();
  const intolerances = useContext(PageContext)?.data.catalog.intolerances ?? [];
  const [dietary, setDietary] = useState<DietaryDraft | null>(() =>
    me ? dietaryDraftFromMe(me) : null,
  );
  const decide = useDecide("dietary", onDone);
  if (!dietary) return null;
  return (
    <StepPage
      actions={
        <Dock
          primary={{
            label: t("onboardingContinue"),
            busy: decide.busy,
            disabled: !isDietaryAnswered(dietary),
            onPress: () =>
              void decide.answer("complete", async () => {
                await saveDietary(dietary);
                await refetch();
              }),
          }}
          later={decide.exit}
        >
          <Failure error={decide.error} />
        </Dock>
      }
    >
      <Lead text="onboardingDietaryLead" />
      {dietary.noRestrictions ? null : <CatalogFeedback />}
      <DietaryFields dietary={dietary} setDietary={setDietary} intolerances={intolerances} />
    </StepPage>
  );
}

/** Still editable while open; only staff can change it once locked. */
function DietaryReviewStep({ onDone }: { onDone: () => void }) {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const intolerances = useContext(PageContext)?.data.catalog.intolerances ?? [];
  const ink = useInk();
  const [changing, setChanging] = useState(false);
  if (!me) return null;
  if (changing) return <DietaryStep onDone={onDone} />;
  const draft = dietaryDraftFromMe(me);
  const chosen = intolerances.filter((item) => draft.intolerances.includes(item.id));
  const sections = draft.noRestrictions
    ? [{ title: null, lines: [t("noRestrictions")] }]
    : [
        { title: t("accountFoodIntolerances"), lines: chosen.map((item) => item.label[language]) },
        { title: t("accountDietaryNotes"), lines: draft.notes.trim() ? [draft.notes.trim()] : [] },
      ].filter((section) => section.lines.length > 0);
  return (
    <StepPage
      actions={
        <Dock
          primary={{
            label: t("onboardingContinue"),
            onPress: () => void markDeviceStep(me.id, "dietary_review").finally(onDone),
          }}
          secondary={
            me.dietaryLocked
              ? undefined
              : { label: t("onboardingDietaryChange"), onPress: () => setChanging(true) }
          }
        />
      }
    >
      <Lead text="onboardingDietaryLead" />
      {draft.intolerances.length > 0 ? <CatalogFeedback /> : null}
      <Points>
        {sections.map((section) => (
          <View key={section.title ?? "none"} style={{ gap: space.xs }}>
            {section.title ? (
              <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>{section.title}</Text>
            ) : null}
            {section.lines.map((line) => (
              <Text
                key={line}
                selectable
                style={{ ...type.body, color: ink.label, fontWeight: "600" }}
              >
                {line}
              </Text>
            ))}
          </View>
        ))}
      </Points>
      {me.dietaryLocked ? (
        <Text style={{ ...type.subhead, color: ink.secondaryLabel }}>
          {t("onboardingDietaryReviewHelp")}
        </Text>
      ) : null}
    </StepPage>
  );
}

/**
 * Runs once the sheet that was just closed has finished sliding away. Finishing the journey
 * dismisses this screen too, and a second dismissal mid-transition leaves the stack broken.
 */
function afterReturn(run: () => Promise<unknown>) {
  const timer = setTimeout(() => void run().catch(() => undefined), 600);
  return () => clearTimeout(timer);
}

/**
 * Consent is only the explicit opt-in: the step completes once the profile is shared, and opting
 * out saves it hidden.
 */
function NetworkingStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const router = useRouter();
  const { me } = useMeContext();
  const decide = useDecide("networking", onDone);
  const [choice, setChoice] = useState<"share" | "decline" | null>(null);
  const opened = useRef(false);
  // Back from the editor: a shared profile is the opt-in, and one left unshared is not taking
  // part, so Continue goes on instead of opening the editor again.
  useFocusEffect(
    useCallback(() => {
      if (!opened.current) return;
      return afterReturn(() => {
        // Read once per visit: what is chosen here afterwards is the person's.
        opened.current = false;
        return fetchNetworkingProfile().then((profile) => {
          if (profile.directoryVisible) void decide.answer("complete");
          else setChoice("decline");
        });
      });
    }, [decide.answer]),
  );
  return (
    <Why
      points={[
        {
          icon: "person.2",
          title: "publicProfileWhy1Title",
          body: attendsAsParticipant(me) ? "publicProfileWhy1Body" : "publicProfileWhy1BodyGuest",
        },
        { icon: "tv", title: "networkingNoticeScreensTitle", body: "publicProfileWhy2Body" },
        { icon: "hand.raised", title: "publicProfileWhy3Title", body: "publicProfileWhy3Body" },
      ]}
      choices={
        <>
          <ChoiceCard
            label={t("networkingOnboardingSetUp")}
            selected={choice === "share"}
            disabled={decide.busy}
            onPress={() => setChoice("share")}
          />
          <ChoiceCard
            label={t("networkingOnboardingOptOut")}
            consequence={t("networkingOnboardingOptOutEffect")}
            selected={choice === "decline"}
            disabled={decide.busy}
            onPress={() => setChoice("decline")}
          />
        </>
      }
      actions={
        <Dock
          primary={{
            label: t("onboardingContinue"),
            busy: decide.busy,
            disabled: choice === null,
            onPress: () => {
              if (choice === "share") {
                opened.current = true;
                router.push(NETWORKING_PROFILE_PATH);
                return;
              }
              void decide.answer("decline", async () =>
                saveNetworkingProfile(
                  { ...draftFromProfile(await fetchNetworkingProfile()), directoryVisible: false },
                  undefined,
                  true,
                ),
              );
            },
          }}
          later={decide.exit}
        >
          <Failure error={decide.error} />
        </Dock>
      }
    />
  );
}

function MentorStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const router = useRouter();
  const { me } = useMeContext();
  const decide = useDecide("mentor_profile", onDone);
  const optOut = useContext(PageContext)?.mentorOptOut;
  // H61: an accepted mentor has only the one answer, already chosen.
  const [choice, setChoice] = useState<"mentor" | "decline" | null>(optOut ? null : "mentor");
  const opened = useRef(false);
  // Back from the help desk settings: a published profile is the opt-in.
  useFocusEffect(
    useCallback(() => {
      if (!opened.current) return;
      return afterReturn(() =>
        apiFetch<{ published: boolean }>("/api/me/helper-profile").then((profile) => {
          if (profile.published) void decide.answer("complete", () => publishMentorProfile(true));
        }),
      );
    }, [decide.answer]),
  );
  // Someone who is not competing hears that helping is not judging.
  const second = attendsAsParticipant(me)
    ? ({ title: "mentorWhy2Title", body: "mentorWhy2Body" } as const)
    : ({ title: "mentorWhyNotJudgingTitle", body: "mentorWhyNotJudgingBody" } as const);
  return (
    <Why
      points={[
        { icon: "hand.raised", title: "mentorWhy1Title", body: "mentorWhy1Body" },
        { icon: "person.2", ...second },
        { icon: "calendar.badge.checkmark", title: "mentorWhy3Title", body: "mentorWhy3Body" },
      ]}
      choices={
        <>
          <ChoiceCard
            label={t("onboardingMentorYes")}
            selected={choice === "mentor"}
            disabled={decide.busy}
            onPress={() => setChoice("mentor")}
          />
          {optOut ? (
            <ChoiceCard
              label={t("onboardingNotTechnical")}
              consequence={t("mentorDeclineEffect")}
              selected={choice === "decline"}
              disabled={decide.busy}
              onPress={() => setChoice("decline")}
            />
          ) : null}
        </>
      }
      actions={
        <Dock
          primary={{
            label: t("onboardingContinue"),
            busy: decide.busy,
            disabled: choice === null,
            onPress: () => {
              if (choice === "decline") return void decide.answer("decline");
              opened.current = true;
              router.push("/helper-profile");
            },
          }}
          later={decide.exit}
        >
          <Failure error={decide.error} />
        </Dock>
      }
    />
  );
}

function RsvpStep({ onDone, onLeave }: { onDone: () => void; onLeave: () => void }) {
  const { t } = useLocale();
  const rsvps = useContext(PageContext)?.data.rsvps;
  const decide = useDecide("rsvp", onDone);
  if (!rsvps) return null;
  // Every open activity needs its answer; "not sure" is one.
  const unanswered = unansweredRsvps(rsvps.items, rsvps.draft).length > 0;
  return (
    <StepPage
      actions={
        <Dock
          primary={{
            label: t("onboardingContinue"),
            busy: decide.busy,
            disabled: !rsvps.data || unanswered,
            onPress: () =>
              void decide.answer("complete", () =>
                rsvps.changed ? rsvps.save() : Promise.resolve(),
              ),
          }}
          later={decide.exit ?? (!rsvps.data && rsvps.error ? { onPress: onLeave } : undefined)}
        >
          <Failure error={decide.error} />
        </Dock>
      }
    >
      <Lead text="onboardingRsvpLead" />
      {!rsvps.data ? (
        <RequestFeedback
          loading={rsvps.loading || !rsvps.error}
          error={rsvps.error}
          onRetry={() => void rsvps.load()}
        />
      ) : null}
      <RsvpFields
        items={rsvps.items}
        draft={rsvps.draft}
        disabled={decide.busy}
        setDraft={rsvps.setDraft}
      />
    </StepPage>
  );
}

function NotificationsStep({ onDone, onLeave }: { onDone: () => void; onLeave: () => void }) {
  const data = useContext(PageContext)?.data;
  return data ? <NotificationChoices data={data} onDone={onDone} onLeave={onLeave} /> : null;
}

function NotificationChoices({
  data,
  onDone,
  onLeave,
}: {
  data: StepData;
  onDone: () => void;
  onLeave: () => void;
}) {
  const { t } = useLocale();
  const { preferences, deviceChecked, checking, pushAllowed, checkDevice } = data;
  const prefs = preferences.prefs;
  // Another phone, or this one before the permission was refused, may still be registered:
  // without notifications here, the emails that replace them stay on.
  const effective = prefs && {
    ...prefs,
    hasPushDevice: (prefs.hasPushDevice ?? true) && pushAllowed,
  };
  const ready = effective && deviceChecked ? effective : null;
  const [draft, setDraft] = useState<Record<string, boolean> | null>(() =>
    ready ? onboardingEmailDraft(ready) : null,
  );
  const decide = useDecide("notifications", onDone);
  useEffect(() => {
    if (ready && draft === null) setDraft(onboardingEmailDraft(ready));
  }, [ready, draft]);
  const phoneAlerts = effective?.hasPushDevice === true;
  const [phase, setPhase] = useState<"phone" | "live" | "email" | null>(() =>
    ready ? (phoneAlerts ? "phone" : "email") : null,
  );
  // Turned on from the email choices: those were the answers for a phone without notifications.
  const hadPhoneAlerts = useRef(phoneAlerts);
  useEffect(() => {
    if (!ready) return;
    if (phoneAlerts && !hadPhoneAlerts.current) {
      setDraft(onboardingEmailDraft(ready));
      setPhase("phone");
    }
    hadPhoneAlerts.current = phoneAlerts;
  }, [ready, phoneAlerts]);
  const liveActivitiesAvailable = useLiveActivitiesSetting().available;
  useEffect(() => {
    if (ready && phase === null) setPhase(phoneAlerts ? "phone" : "email");
  }, [ready, phase, phoneAlerts]);
  const reportPhase = useContext(PhaseFractionContext);
  useEffect(() => {
    if (phase === null) return;
    const phases = [
      ...(phoneAlerts ? ["phone"] : []),
      ...(phoneAlerts && liveActivitiesAvailable ? ["live"] : []),
      "email",
    ];
    reportPhase((phases.indexOf(phase) + 1) / phases.length);
  }, [phase, phoneAlerts, liveActivitiesAvailable, reportPhase]);
  const labels = {
    queue: t("queueCalls"),
    schedule: t("notificationsActivityReminders"),
    challenge: t("notificationsChallenges"),
  };
  const later = decide.exit;
  if (!prefs || !effective || !draft || !deviceChecked || phase === null) {
    const failed = deviceChecked && !preferences.loading && preferences.error !== null;
    return (
      <StepPage
        key="loading"
        actions={<Dock later={later ?? (failed ? { onPress: onLeave } : undefined)} />}
      >
        <RequestFeedback
          loading={!failed}
          error={preferences.error}
          onRetry={() => void preferences.load()}
        />
      </StepPage>
    );
  }
  if (phase === "phone")
    return (
      <StepPage
        key="phone"
        actions={
          <Dock
            primary={{
              label: t("onboardingContinue"),
              onPress: () => setPhase(liveActivitiesAvailable ? "live" : "email"),
            }}
            later={later}
          >
            <Failure error={decide.error} />
          </Dock>
        }
      >
        <PhoneAlerts preferences={preferences} />
      </StepPage>
    );
  if (phase === "live")
    return (
      <StepPage
        key="live"
        actions={
          <Dock
            primary={{ label: t("onboardingContinue"), onPress: () => setPhase("email") }}
            later={later}
            onBack={() => setPhase("phone")}
          >
            <Failure error={decide.error} />
          </Dock>
        }
      >
        <LiveActivitiesPhase />
      </StepPage>
    );
  return (
    <StepPage
      key="email"
      actions={
        <Dock
          primary={{
            label: t("onboardingContinue"),
            busy: decide.busy,
            onPress: () =>
              void decide.answer("complete", async () => {
                emitNotificationPreferenceChange(
                  await completeNotificationOnboarding(prefs, draft),
                );
              }),
          }}
          later={later}
          onBack={
            phoneAlerts ? () => setPhase(liveActivitiesAvailable ? "live" : "phone") : undefined
          }
        >
          <Failure error={decide.error} />
        </Dock>
      }
    >
      {phoneAlerts ? null : (
        <Section title={t("onboardingPhoneAlerts")} footer={t("onboardingEmailWithoutPush")}>
          <AuthLink
            role="button"
            label={t(pushAllowed ? "retry" : "mobileSurfaceOpenSettings")}
            disabled={checking}
            onPress={() => void (pushAllowed ? checkDevice() : Linking.openSettings())}
          />
        </Section>
      )}
      <Section title={t("emailLabel")} footer={t("onboardingNotificationsEditLater")}>
        {ONBOARDING_CATEGORIES.map((category, position) => (
          <View key={category}>
            {position > 0 ? <Separator /> : null}
            <ToggleRow
              label={labels[category]}
              value={draft[category] === true}
              disabled={decide.busy || onboardingEmailLocked(effective, category)}
              onChange={(on) => setDraft((current) => current && { ...current, [category]: on })}
            />
          </View>
        ))}
      </Section>
    </StepPage>
  );
}

const PHONE_CATEGORIES = ["announcements", "schedule", "challenge"] as const;

function PhoneAlerts({
  preferences,
}: {
  preferences: ReturnType<typeof useNotificationPreferences>;
}) {
  const { t } = useLocale();
  return (
    <Section title={t("onboardingPhoneAlerts")}>
      {PHONE_CATEGORIES.map((category, position) => (
        <View key={category}>
          {position > 0 ? <Separator /> : null}
          <ToggleRow
            label={categoryTitle(category, t)}
            value={preferences.enabledFor(category, "push")}
            busy={preferences.savingKey === `${category}:push`}
            onChange={(on) => void preferences.toggle(category, "push", on)}
          />
        </View>
      ))}
    </Section>
  );
}

function LiveActivitiesPhase() {
  const { t } = useLocale();
  const liveActivities = useLiveActivitiesSetting();
  const kinds = useLiveActivityKinds(liveActivities.available && liveActivities.enabled);
  const name = t(liveActivities.platform === "android" ? "liveUpdates" : "liveActivities");
  return (
    <>
      <Section>
        <ToggleRow
          label={name}
          busy={liveActivities.busy}
          value={liveActivities.enabled}
          onChange={(on) => void liveActivities.toggle(on)}
        />
      </Section>
      {liveActivities.enabled && kinds.kinds.length > 0 ? (
        <Section
          title={t("onboardingLiveKinds")}
          footer={kinds.kinds.length > 1 ? t("liveActivityOrderFooter") : undefined}
        >
          <KindOrderList
            kinds={kinds.kinds}
            busyKind={kinds.busyKind}
            onToggle={(kind, on) => void kinds.toggle(kind, on)}
            onReorder={(order) => void kinds.reorder(order)}
          />
        </Section>
      ) : null}
    </>
  );
}
