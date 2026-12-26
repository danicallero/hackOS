import type { OnboardingStatus, OnboardingStep } from "@hackos/shared/onboarding";
import { withRequestTimeout } from "@hackos/shared/request-timeout";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Linking, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AuthLink } from "@/components/auth-ui";
import { DietaryFields } from "@/components/dietary-fields";
import { BACKDROP_INK, InkContext, useInk } from "@/components/form-ink";
import { KindOrderList } from "@/components/live-activity-kinds-screen";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { categoryTitle } from "@/components/notification-settings-screen";
import {
  Dock,
  Failure,
  Lead,
  PageContext,
  PhaseFractionContext,
  PointRow,
  Points,
  Progress,
  StepPage,
  useDecide,
} from "@/components/onboarding-frame";
import { MentorStep } from "@/components/onboarding-mentor-step";
import { NetworkingStep } from "@/components/onboarding-share-step";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { SideBleed } from "@/components/side-bleed";
import { SortableScrollLock } from "@/components/sortable-list";
import type { SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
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
import { emitNotificationPreferenceChange } from "@/lib/notification-events";
import {
  completeNotificationOnboarding,
  ONBOARDING_CATEGORIES,
  onboardingEmailDraft,
  onboardingEmailLocked,
} from "@/lib/notification-onboarding";
import { markDeviceStep } from "@/lib/onboarding-device";
import {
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
import { useNotificationPreferences } from "@/lib/use-notification-preferences";
import { colors, space, type } from "@/theme";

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
    forward,
    turn: setForward,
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
          <StepDataContext.Provider value={data}>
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
          </StepDataContext.Provider>
        </SortableScrollLock.Provider>
      </InkContext.Provider>
    </View>
  );
}

type StepData = ReturnType<typeof useStepData>;

const StepDataContext = createContext<StepData | null>(null);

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

/** Without the list, someone with intolerances could not mark theirs or see what they said. */
function CatalogFeedback() {
  const catalog = useContext(StepDataContext)?.catalog;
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
  const intolerances = useContext(StepDataContext)?.catalog.intolerances ?? [];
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
  const intolerances = useContext(StepDataContext)?.catalog.intolerances ?? [];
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

function RsvpStep({ onDone, onLeave }: { onDone: () => void; onLeave: () => void }) {
  const { t } = useLocale();
  const rsvps = useContext(StepDataContext)?.rsvps;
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
  const data = useContext(StepDataContext);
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
