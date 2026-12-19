import type { OnboardingStatus, OnboardingStep } from "@hackos/shared/onboarding";
import { Image } from "expo-image";
import * as Notifications from "expo-notifications";
import { type Href, useFocusEffect, useRouter } from "expo-router";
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
import {
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInLeft, FadeInRight, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AuthLink } from "@/components/auth-ui";
import { DietaryFields } from "@/components/dietary-fields";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext, useInk } from "@/components/form-ink";
import { KindOrderList } from "@/components/live-activity-kinds-screen";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { categoryTitle } from "@/components/notification-settings-screen";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { SideBleed } from "@/components/side-bleed";
import { SortableScrollLock } from "@/components/sortable-list";
import { StepNavigationRow } from "@/components/step-navigation-row";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import { BRAND_EVENT_LOCKUP } from "@/lib/brand-artwork";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useLiveActivitiesSetting } from "@/lib/live-activities/use-live-activities-setting";
import { useLiveActivityKinds } from "@/lib/live-activities/use-live-activity-kinds";
import { useMeContext } from "@/lib/me-context";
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
  type OnboardingCompany,
  readLocalOnboarding,
  readOnboarding,
} from "@/lib/onboarding-journey";
import {
  type DietaryDraft,
  dietaryDraftFromMe,
  isDietaryAnswered,
  saveDietary,
} from "@/lib/profile-tasks";
import { registerForPushNotifications } from "@/lib/push";
import { unansweredRsvps, useRsvps } from "@/lib/rsvps";
import type { Me } from "@/lib/types";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";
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

/** Each step borrows an activity category's colour, so moving on is visible at a glance. */
const WASH: Record<JourneyStep, string> = {
  dietary: "meal",
  dietary_review: "meal",
  networking: "workshop",
  mentor_profile: "games",
  rsvp: "ceremony",
  notifications: "deadline",
};

/**
 * The resumable onboarding journey, one step at a time. The server decides which
 * steps are open (anything done on the web, skipped or declined is not listed);
 * each answer is persisted, and leaving at any point only postpones the rest.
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
  const [companies, setCompanies] = useState<OnboardingCompany[]>([]);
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
      setCompanies(journey.companies ?? []);
      setDeferrable(
        new Set(
          journey.steps.filter((item) => item.actions.includes("defer")).map((item) => item.step),
        ),
      );
      setQueue(journeySteps(journey, me, local));
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Failed to load"));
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
  // H73: a sponsor representative ends at their company; everyone else just closes the journey.
  const handoff = me?.isSponsorRep ? companies : [];
  const completion = queue !== null && queue.length > 0 && index === queue.length;
  const data = useStepData(queue, step);
  // A step with phases of its own reports how far through them the person is.
  const [phaseFraction, setPhaseFraction] = useState<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each step starts its bar over.
  useEffect(() => setPhaseFraction(null), [step]);
  const [forward, setForward] = useState(true);

  function finish(then?: string) {
    router.back();
    if (then) router.push(then as Href);
    // After the dismissal: a new profile mid-slide re-renders the screen being dismissed.
    setTimeout(() => void refetch(), 600);
  }

  function next() {
    if (!queue) return;
    void haptic("light");
    if (index + 1 >= queue.length && handoff.length === 0) finish();
    else {
      setForward(true);
      setIndex(index + 1);
    }
  }

  const wash = step ? WASH[step] : "talk";
  const page = {
    dragging,
    decided,
    deferrable,
    mentorOptOut,
    data,
    forward,
    back:
      step || completion
        ? () => {
            setForward(false);
            setIndex(index - 1);
          }
        : undefined,
    symbol: step ? ICONS[step] : completion ? ("checkmark.seal" as const) : ("sparkles" as const),
    title: step
      ? t(TITLES[step])
      : completion
        ? t("onboardingStepCompletion")
        : t("onboardingTitle"),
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
              ) : completion ? (
                <Completion
                  companies={handoff}
                  onOpen={(company) => finish(`/companies/${company.id}`)}
                />
              ) : (
                <Intro
                  steps={queue}
                  companies={companies}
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
  /** What choosing it means, when the label alone does not say. */
  consequence?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}

type StepData = ReturnType<typeof useStepData>;

/** What the steps need is read as soon as the queue is known, so a step arrives filled in. */
function useStepData(queue: JourneyStep[] | null, step: JourneyStep | null) {
  const { me } = useMeContext();
  const meId = me?.id;
  const wants = (name: JourneyStep) => queue?.includes(name) ?? false;
  const { intolerances } = useFoodIntolerances(wants("dietary") || wants("dietary_review"));
  const rsvps = useRsvps(wants("rsvp") ? (meId ?? null) : null);
  const preferences = useNotificationPreferences();
  const [deviceChecked, setDeviceChecked] = useState(false);
  const [pushAllowed, setPushAllowed] = useState(false);
  const loadPreferences = preferences.load;
  const asksNotifications = wants("notifications");
  const onNotifications = step === "notifications";
  // Email defaults and the queue lock depend on this device being registered, so register first.
  // Registering may prompt for permission, which waits for the step that explains it.
  const checkDevice = useCallback(async () => {
    if (meId === undefined) return;
    if (!onNotifications && (await Notifications.getPermissionsAsync()).status !== "granted")
      return;
    // A read already under way may predate the registration, so let it end and read again.
    await Promise.all([
      registerForPushNotifications(meId, { prompt: onNotifications }).catch(() => undefined),
      loadPreferences(),
    ]);
    setPushAllowed((await Notifications.getPermissionsAsync()).status === "granted");
    await loadPreferences();
    setDeviceChecked(true);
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
  return { intolerances, rsvps, preferences, deviceChecked, pushAllowed, checkDevice };
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = process.env.EXPO_OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () =>
      setOpen(true),
    );
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
      setOpen(false),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

/**
 * Back and the one way forward, which stays disabled until the step can be finished. Putting
 * the step off is the only other exit: quiet, above them, and gone while typing.
 */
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
  /** Overrides going to the previous step, for a step with phases of its own. */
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

/** One of a choice step's two answers: picking it only selects, Continue acts on it. */
function ChoiceCard({
  label,
  consequence,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  /** What choosing it means, when the label alone does not say. */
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

/** Why the organization asks, before the questions. */
function Lead({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return (
    <Text selectable style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
      {t(text)}
    </Text>
  );
}

/** One step: what it says scrolls, what it asks stays docked at the bottom. */
function StepPage({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  const page = useContext(PageContext);
  const readable = useParticipantLayout("form", true);
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const typing = useKeyboardOpen();
  // The only typed field closes its step, so the end of the page is where it is.
  useEffect(() => {
    if (!typing) return;
    const shown = Keyboard.addListener("keyboardDidShow", () => scroll.current?.scrollToEnd());
    scroll.current?.scrollToEnd();
    return () => shown.remove();
  }, [typing]);
  if (!page) return null;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        scrollEnabled={!page.dragging}
        alwaysBounceVertical={false}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: space.xxl,
          ...readable.content,
          paddingBottom: space.xxl,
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
            accessibilityRole="header"
            selectable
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
      <View
        style={{
          ...readable.content,
          gap: space.xs,
          paddingBottom: typing ? space.sm : Math.max(space.lg, insets.bottom),
          paddingTop: space.sm,
        }}
      >
        {actions}
      </View>
    </KeyboardAvoidingView>
  );
}

/** The edition's own mark: the journey speaks for the event, not for the app. */
function EventLockup() {
  const { source, width, height, label } = BRAND_EVENT_LOCKUP;
  const tall = 20;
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

const JOINING_AS: Record<NonNullable<Me["attendanceKind"]>, MessageKey> = {
  participant: "onboardingJoiningAsParticipant",
  mentor: "onboardingJoiningAsMentor",
  sponsor: "onboardingJoiningAsSponsor",
  staff: "onboardingJoiningAsStaff",
};

/** Who the person joins as, and for a sponsor representative with which companies. */
function joiningLine(
  me: Me | null,
  companies: readonly OnboardingCompany[],
  t: ReturnType<typeof useLocale>["t"],
): string {
  const kind = me?.attendanceKind ?? null;
  const names = companies.map((company) => company.name);
  const last = names.pop();
  if (kind === "sponsor" && last) {
    const list = names.length ? `${names.join(", ")} ${t("onboardingListAnd")} ${last}` : last;
    return t("onboardingJoiningAsRep", { companies: list });
  }
  return kind ? t(JOINING_AS[kind]) : t("onboardingIntroSub");
}

function Intro({
  steps,
  companies = [],
  onStart,
  onLater,
}: {
  steps: JourneyStep[];
  companies?: readonly OnboardingCompany[];
  onStart: () => void;
  onLater: () => void;
}) {
  const { t } = useLocale();
  const { me } = useMeContext();
  return (
    <StepPage
      actions={
        <Dock
          primary={{ label: t("onboardingStart"), onPress: onStart }}
          later={{ onPress: onLater }}
        />
      }
    >
      <Text style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
        {joiningLine(me, companies, t)}
      </Text>
      <Points>
        {steps.map((item) => (
          <PointRow key={item} icon={ICONS[item]} title={t(TITLES[item])} body={t(BLURBS[item])} />
        ))}
      </Points>
    </StepPage>
  );
}

/** H73: the journey hands a representative over to their company, or lets them pick one. */
function Completion({
  companies,
  onOpen,
}: {
  companies: readonly OnboardingCompany[];
  onOpen: (company: OnboardingCompany) => void;
}) {
  const { t } = useLocale();
  const [only] = companies;
  const primary =
    companies.length === 1 && only
      ? { label: t("onboardingOpenCompany", { company: only.name }), onPress: () => onOpen(only) }
      : {
          label: t("onboardingOpenCompanies"),
          onPress: () =>
            alert(t("onboardingOpenCompanies"), undefined, [
              ...companies.map((company) => ({
                text: company.name,
                onPress: () => onOpen(company),
              })),
              { text: t("cancel"), style: "cancel" as const },
            ]),
        };
  return <StepPage actions={<Dock primary={primary} />}>{null}</StepPage>;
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

/** The points share one of the editor's translucent cards. */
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

/** Why first, then the two answers, so the person decides before any form appears. */
function Why({
  points,
  note,
  choices,
  actions,
}: {
  points: { icon: SymbolViewProps["name"]; title: MessageKey; body: MessageKey }[];
  note?: ReactNode;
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
      {note}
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
      return <RsvpStep onDone={onDone} />;
    case "notifications":
      return <NotificationsStep onDone={onDone} />;
    default:
      return <Intro steps={[]} onStart={onLeave} onLater={onLeave} />;
  }
}

const ANSWERED = { complete: "completed", skip: "skipped", decline: "declined" } as const;

/** A closed step takes only a change of mind: finishing what was turned down, or turning it down. */
function changesAnswer(answered: OnboardingStatus | undefined, action: keyof typeof ANSWERED) {
  if (!answered) return true;
  return action !== "skip" && answered !== ANSWERED[action];
}

/** Persists an answer, then moves on; a failure keeps the person on the step with Retry. */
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
      // Already decided elsewhere (the web, another phone): the answer stands, move on.
      if (cause instanceof ApiError && cause.status === 409) {
        onDone();
      } else setError(cause instanceof Error ? cause : new Error("Failed to save"));
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    run,
    /** "Remind me later", while the server still lets the step be put off. */
    exit: page?.deferrable.has(step)
      ? {
          disabled: busy,
          onPress: () =>
            void run(async () => {
              if (!decided?.has(step)) await decideStep(step, "defer");
            }),
        }
      : undefined,
    answer: (action: "complete" | "skip" | "decline", before?: () => Promise<unknown>) =>
      run(async () => {
        await before?.();
        const answered = decided?.get(step);
        if (changesAnswer(answered, action)) await decideStep(step, action);
        decided?.set(step, ANSWERED[action]);
        if (!me) return;
        if (step === "notifications") await markDeviceStep(me.id, "notifications");
        // Just entered here: nothing left to read back.
        if (step === "dietary") await markDeviceStep(me.id, "dietary_review");
      }),
  };
}

function Failure({ error }: { error: Error | null }) {
  return error ? <RequestFeedback error={error} /> : null;
}

function DietaryStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me, refetch } = useMeContext();
  const intolerances = useContext(PageContext)?.data.intolerances ?? [];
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
      <DietaryFields dietary={dietary} setDietary={setDietary} intolerances={intolerances} />
    </StepPage>
  );
}

/** Dietary data entered elsewhere, read back: changed here while still open, by the staff once locked. */
function DietaryReviewStep({ onDone }: { onDone: () => void }) {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const intolerances = useContext(PageContext)?.data.intolerances ?? [];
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
 * Consent is only ever the explicit opt-in: setting up opens the profile editor
 * and the step completes once the profile is shared; opting out saves it hidden.
 */
function NetworkingStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const router = useRouter();
  const { me } = useMeContext();
  const decide = useDecide("networking", onDone);
  const [choice, setChoice] = useState<"share" | "decline" | null>(null);
  const opened = useRef(false);
  // Back from the editor: a shared profile is the opt-in.
  useFocusEffect(
    useCallback(() => {
      if (!opened.current) return;
      return afterReturn(() =>
        fetchNetworkingProfile().then((profile) => {
          if (profile.directoryVisible) void decide.answer("complete");
        }),
      );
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
        {
          icon: "person.crop.circle",
          title: "publicProfileWhy2Title",
          body: "publicProfileWhy2Body",
        },
        { icon: "hand.raised", title: "publicProfileWhy3Title", body: "publicProfileWhy3Body" },
      ]}
      note={
        <Text style={{ ...type.footnote, color: BACKDROP_INK.secondaryLabel }}>
          {t("publicProfileExplainScreensBody")}
        </Text>
      }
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
                router.push(`${NETWORKING_PROFILE_PATH}?from=onboarding`);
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
          if (profile.published) void decide.answer("complete");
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
              label={t("mentorDecline")}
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

function RsvpStep({ onDone }: { onDone: () => void }) {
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
          later={decide.exit}
        />
      }
    >
      <Lead text="onboardingRsvpLead" />
      {!rsvps.data ? (
        <RequestFeedback
          loading={rsvps.loading}
          error={rsvps.error}
          onRetry={() => void rsvps.load()}
        />
      ) : null}
      <RsvpFields
        items={rsvps.items}
        draft={rsvps.draft}
        disabled={decide.busy}
        showTitle={false}
        setDraft={rsvps.setDraft}
      />
      <Failure error={decide.error} />
    </StepPage>
  );
}

function NotificationsStep({ onDone }: { onDone: () => void }) {
  const data = useContext(PageContext)?.data;
  return data ? <NotificationChoices data={data} onDone={onDone} /> : null;
}

function NotificationChoices({ data, onDone }: { data: StepData; onDone: () => void }) {
  const { t } = useLocale();
  const { preferences, deviceChecked, pushAllowed, checkDevice } = data;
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
  if (!prefs || !effective || !draft || !deviceChecked || phase === null)
    return (
      <StepPage key="loading" actions={<Dock later={later} />}>
        <RequestFeedback
          loading={preferences.loading}
          error={preferences.error}
          onRetry={() => void preferences.load()}
        />
      </StepPage>
    );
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
        />
      }
    >
      {phoneAlerts ? null : (
        <Section title={t("onboardingPhoneAlerts")} footer={t("onboardingEmailWithoutPush")}>
          <AuthLink
            role="button"
            label={t(pushAllowed ? "retry" : "mobileSurfaceOpenSettings")}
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
      <Failure error={decide.error} />
    </StepPage>
  );
}

const PHONE_CATEGORIES = ["announcements", "schedule", "challenge"] as const;

/** Push alerts for this phone; every switch saves as it changes. */
function PhoneAlerts({
  preferences,
}: {
  preferences: ReturnType<typeof useNotificationPreferences>;
}) {
  const { t } = useLocale();
  return (
    <>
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
      {preferences.actionError ? (
        <RequestFeedback error={preferences.actionError} onRetry={preferences.retry} />
      ) : null}
    </>
  );
}

/** Live Activities: the master switch, then which kinds may take a slot. */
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
      {kinds.actionError ? (
        <RequestFeedback error={kinds.actionError} onRetry={kinds.retry} />
      ) : null}
    </>
  );
}
