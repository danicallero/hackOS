import type { OnboardingStep } from "@hackos/shared/onboarding";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActionButton,
  FloatingGlassButton,
  Section,
  Separator,
  ToggleRow,
} from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { apiFetch } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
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
import {
  decideStep,
  deferUntilTomorrow,
  type JourneyStep,
  journeySteps,
  markOnboardingHandled,
  readOnboarding,
} from "@/lib/onboarding-journey";
import {
  type DietaryDraft,
  dietaryDraftFromMe,
  isDietaryAnswered,
  saveDietary,
  setNoRestrictions,
  toggleIntolerance,
} from "@/lib/profile-tasks";
import { useRsvps } from "@/lib/rsvps";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";
import { useNotificationPreferences } from "@/lib/use-notification-preferences";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const TITLES: Record<JourneyStep, MessageKey> = {
  dietary: "onboardingStepDietary",
  networking: "onboardingStepNetworking",
  mentor_profile: "onboardingStepMentor",
  rsvp: "onboardingStepRsvp",
  notifications: "onboardingStepNotifications",
};
const BLURBS: Record<JourneyStep, MessageKey> = {
  dietary: "onboardingDescDietary",
  networking: "onboardingDescNetworking",
  mentor_profile: "onboardingDescMentor",
  rsvp: "onboardingDescRsvp",
  notifications: "onboardingDescNotifications",
};
const ICONS: Record<JourneyStep, SymbolViewProps["name"]> = {
  dietary: "fork.knife",
  networking: "person.2",
  mentor_profile: "hand.raised",
  rsvp: "calendar.badge.checkmark",
  notifications: "bell",
};

/**
 * The resumable onboarding journey, one step at a time. The server decides which
 * steps are open (anything done on the web, skipped or declined is not listed);
 * each answer is persisted, and leaving at any point only postpones the rest.
 */
export default function OnboardingJourneyScreen() {
  const readable = useParticipantLayout("form");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const { me, refetch } = useMeContext();
  const [queue, setQueue] = useState<JourneyStep[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  // -1 is the intro; the queue is fixed at entry so answered steps do not shift the progress.
  const [index, setIndex] = useState(-1);
  const meId = me?.id;

  const load = useCallback(async () => {
    setError(null);
    try {
      setQueue(journeySteps(await readOnboarding(), me));
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Failed to load"));
    }
  }, [me]);

  useEffect(() => {
    if (meId !== undefined) markOnboardingHandled(meId);
  }, [meId]);
  const loaded = useRef(false);
  useEffect(() => {
    if (me && !loaded.current) {
      loaded.current = true;
      void load();
    }
  }, [me, load]);

  const topInset = process.env.EXPO_OS === "android" ? insets.top : 0;
  const step = queue && index >= 0 ? queue[index] : null;

  function next() {
    if (!queue) return;
    void haptic("light");
    if (index + 1 >= queue.length) {
      void refetch();
      router.back();
    } else setIndex(index + 1);
  }

  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <ScrollView
        alwaysBounceVertical
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: 22,
          ...readable.content,
          paddingBottom: Math.max(32, insets.bottom + 16),
          paddingTop: 16 + topInset,
        }}
      >
        <View style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: 52 }}>
          <Text
            accessibilityRole="header"
            selectable
            style={{
              color: colors.label,
              fontSize: type.title3.fontSize,
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {step ? t(TITLES[step]) : t("onboardingTitle")}
          </Text>
        </View>

        {!queue ? (
          <RequestFeedback loading={!error} error={error} onRetry={() => void load()} />
        ) : step ? (
          <>
            <Progress count={queue.length} index={index} />
            <StepBody step={step} onDone={next} onLeave={() => router.back()} />
          </>
        ) : (
          <Intro
            steps={queue}
            onStart={() => (queue.length ? setIndex(0) : router.back())}
            onLater={() => router.back()}
          />
        )}
      </ScrollView>
      <FloatingGlassButton
        top={16 + topInset}
        side="left"
        icon="xmark"
        accessibilityLabel={t("onboardingLater")}
        onPress={() => router.back()}
      />
    </View>
  );
}

function Progress({ count, index }: { count: number; index: number }) {
  const { t } = useLocale();
  return (
    <View
      accessibilityLabel={t("onboardingStepOf", { n: String(index + 1), total: String(count) })}
      style={{ gap: space.sm }}
    >
      <Text style={{ ...type.footnote, color: colors.secondaryLabel }}>
        {t("onboardingStepOf", { n: String(index + 1), total: String(count) })}
      </Text>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        {Array.from({ length: count }, (_, position) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length segments, no reordering.
            key={position}
            style={{
              backgroundColor:
                position < index
                  ? colors.success
                  : position === index
                    ? colors.accent
                    : colors.separator,
              borderRadius: 3,
              flex: 1,
              height: 5,
            }}
          />
        ))}
      </View>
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
    <>
      <Text style={{ ...type.callout, color: colors.secondaryLabel, textAlign: "center" }}>
        {t("onboardingIntroSub")}
      </Text>
      <Section>
        {steps.map((item, position) => (
          <View key={item}>
            {position > 0 ? <Separator /> : null}
            <PointRow icon={ICONS[item]} title={t(TITLES[item])} body={t(BLURBS[item])} />
          </View>
        ))}
      </Section>
      <View style={{ gap: space.sm }}>
        <ActionButton label={t("onboardingStart")} variant="filled" onPress={onStart} />
        <ActionButton label={t("onboardingLater")} onPress={onLater} />
      </View>
    </>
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
    <View style={{ flexDirection: "row", gap: space.md, padding: space.lg }}>
      <View
        style={{
          alignItems: "center",
          backgroundColor: colors.accentSurface,
          borderRadius: 20,
          height: 40,
          justifyContent: "center",
          width: 40,
        }}
      >
        <SymbolView name={icon} tintColor={colors.accent} size={19} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          selectable
          style={{ color: colors.label, fontSize: type.body.fontSize, fontWeight: "600" }}
        >
          {title}
        </Text>
        <Text selectable style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}>
          {body}
        </Text>
      </View>
    </View>
  );
}

/** Why first, with the opt-out, so the person decides before any form appears. */
function Why({
  points,
  children,
}: {
  points: { icon: SymbolViewProps["name"]; title: MessageKey; body: MessageKey }[];
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <>
      <Section>
        {points.map((point, position) => (
          <View key={point.title}>
            {position > 0 ? <Separator /> : null}
            <PointRow icon={point.icon} title={t(point.title)} body={t(point.body)} />
          </View>
        ))}
      </Section>
      <View style={{ gap: space.sm }}>{children}</View>
    </>
  );
}

type StepProps = { step: JourneyStep; onDone: () => void; onLeave: () => void };

function StepBody({ step, onDone, onLeave }: StepProps) {
  // Each step is its own component, so leaving and returning keeps no stale drafts.
  switch (step) {
    case "dietary":
      return <DietaryStep onDone={onDone} />;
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

/** Persists an answer, then moves on; a failure keeps the person on the step with Retry. */
function useDecide(step: OnboardingStep, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Failed to save"));
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    run,
    later: () => run(() => decideStep(step, "defer", deferUntilTomorrow()).then(() => undefined)),
    answer: (action: "complete" | "skip" | "decline", before?: () => Promise<unknown>) =>
      run(async () => {
        await before?.();
        await decideStep(step, action);
      }),
  };
}

function Failure({ error, retrying }: { error: Error | null; retrying: boolean }) {
  return error ? <RequestFeedback error={error} retrying={retrying} /> : null;
}

function DietaryStep({ onDone }: { onDone: () => void }) {
  const { t, language } = useLocale();
  const { me, refetch } = useMeContext();
  const { intolerances } = useFoodIntolerances(true);
  const [dietary, setDietary] = useState<DietaryDraft | null>(() =>
    me ? dietaryDraftFromMe(me) : null,
  );
  const decide = useDecide("dietary", onDone);
  const [needsAnswer, setNeedsAnswer] = useState(false);
  if (!dietary) return null;
  return (
    <>
      <Section>
        <ToggleRow
          label={t("noRestrictions")}
          value={dietary.noRestrictions}
          onChange={(on) => setDietary((current) => current && setNoRestrictions(current, on))}
        />
      </Section>
      {intolerances.length > 0 ? (
        <Section title={t("accountFoodIntolerances")}>
          {intolerances.map((item, position) => (
            <View key={item.id}>
              {position > 0 ? <Separator /> : null}
              <ToggleRow
                label={item.label[language]}
                value={dietary.intolerances.includes(item.id)}
                onChange={(on) =>
                  setDietary((current) => current && toggleIntolerance(current, item.id, on))
                }
              />
            </View>
          ))}
        </Section>
      ) : null}
      <Section title={t("accountDietaryNotes")} footer={t("dietaryDataHandlingNote")}>
        <TextInput
          accessibilityLabel={t("accountDietaryNotes")}
          editable={!dietary.noRestrictions}
          multiline
          onChangeText={(notes) => setDietary((current) => current && { ...current, notes })}
          placeholder={t("accountDietaryNotes")}
          placeholderTextColor={colors.tertiaryLabel}
          style={{
            color: dietary.noRestrictions ? colors.tertiaryLabel : colors.label,
            fontSize: type.callout.fontSize,
            lineHeight: 22,
            minHeight: 90,
            padding: 16,
            textAlignVertical: "top",
          }}
          value={dietary.notes}
        />
      </Section>
      {needsAnswer ? (
        <Text style={{ ...type.footnote, color: colors.destructive }}>
          {t("dietaryAnswerRequired")}
        </Text>
      ) : null}
      <Failure error={decide.error} retrying={decide.busy} />
      <ActionButton
        label={t("onboardingContinue")}
        variant="filled"
        busy={decide.busy}
        onPress={() => {
          if (!isDietaryAnswered(dietary)) return setNeedsAnswer(true);
          void decide.answer("complete", async () => {
            await saveDietary(dietary);
            await refetch();
          });
        }}
      />
      <ActionButton
        label={t("onboardingLater")}
        disabled={decide.busy}
        onPress={() => void decide.later()}
      />
    </>
  );
}

/**
 * Consent is only ever the explicit opt-in: setting up opens the profile editor
 * and the step completes once the profile is shared; "No thanks" saves it hidden.
 */
function NetworkingStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const router = useRouter();
  const decide = useDecide("networking", onDone);
  const opened = useRef(false);
  // Back from the editor: a shared profile is the opt-in.
  useFocusEffect(
    useCallback(() => {
      if (!opened.current) return;
      void fetchNetworkingProfile().then((profile) => {
        if (profile.directoryVisible) void decide.answer("complete");
      });
    }, [decide.answer]),
  );
  return (
    <Why
      points={[
        { icon: "person.2", title: "publicProfileWhy1Title", body: "publicProfileWhy1Body" },
        {
          icon: "person.crop.circle",
          title: "publicProfileWhy2Title",
          body: "publicProfileWhy2Body",
        },
        { icon: "hand.raised", title: "publicProfileWhy3Title", body: "publicProfileWhy3Body" },
      ]}
    >
      <Text style={{ ...type.footnote, color: colors.secondaryLabel }}>
        {t("publicProfileExplainScreensBody")}
      </Text>
      <Failure error={decide.error} retrying={decide.busy} />
      <ActionButton
        label={t("networkingOnboardingSetUp")}
        variant="filled"
        disabled={decide.busy}
        onPress={() => {
          opened.current = true;
          router.push(NETWORKING_PROFILE_PATH);
        }}
      />
      <ActionButton
        label={t("networkingOnboardingHidden")}
        variant="outlined"
        disabled={decide.busy}
        onPress={() =>
          void decide.answer("decline", async () =>
            saveNetworkingProfile(
              { ...draftFromProfile(await fetchNetworkingProfile()), directoryVisible: false },
              undefined,
              true,
            ),
          )
        }
      />
      <ActionButton
        label={t("onboardingLater")}
        disabled={decide.busy}
        onPress={() => void decide.later()}
      />
    </Why>
  );
}

function MentorStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const router = useRouter();
  const decide = useDecide("mentor_profile", onDone);
  const opened = useRef(false);
  // Back from the help desk settings: a published profile is the opt-in.
  useFocusEffect(
    useCallback(() => {
      if (!opened.current) return;
      void apiFetch<{ published: boolean }>("/api/me/helper-profile").then((profile) => {
        if (profile.published) void decide.answer("complete");
      });
    }, [decide.answer]),
  );
  return (
    <Why
      points={[
        { icon: "hand.raised", title: "mentorWhy1Title", body: "mentorWhy1Body" },
        { icon: "person.2", title: "mentorWhy2Title", body: "mentorWhy2Body" },
        { icon: "calendar.badge.checkmark", title: "mentorWhy3Title", body: "mentorWhy3Body" },
      ]}
    >
      <Failure error={decide.error} retrying={decide.busy} />
      <ActionButton
        label={t("onboardingMentorYes")}
        variant="filled"
        disabled={decide.busy}
        onPress={() => {
          opened.current = true;
          router.push("/helper-profile");
        }}
      />
      <ActionButton
        label={t("onboardingNoThanks")}
        variant="outlined"
        disabled={decide.busy}
        onPress={() => void decide.answer("skip")}
      />
      <ActionButton
        label={t("onboardingLater")}
        disabled={decide.busy}
        onPress={() => void decide.later()}
      />
    </Why>
  );
}

function RsvpStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const rsvps = useRsvps(me?.id ?? null);
  const decide = useDecide("rsvp", onDone);
  return (
    <>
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
        onChange={(id, answer) => rsvps.setDraft((draft) => ({ ...draft, [id]: answer }))}
      />
      <Failure error={decide.error} retrying={decide.busy} />
      <ActionButton
        label={t("onboardingContinue")}
        variant="filled"
        busy={decide.busy}
        disabled={!rsvps.data}
        onPress={() =>
          void decide.answer("complete", () => (rsvps.changed ? rsvps.save() : Promise.resolve()))
        }
      />
      <ActionButton
        label={t("onboardingLater")}
        disabled={decide.busy}
        onPress={() => void decide.later()}
      />
    </>
  );
}

function NotificationsStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const preferences = useNotificationPreferences();
  const prefs = preferences.prefs;
  const [draft, setDraft] = useState<Record<string, boolean> | null>(null);
  const decide = useDecide("notifications", onDone);
  useEffect(() => {
    if (prefs && draft === null) setDraft(onboardingEmailDraft(prefs));
  }, [prefs, draft]);
  const labels = {
    queue: t("queueCalls"),
    schedule: t("notificationsActivityReminders"),
    challenge: t("notificationsChallenges"),
  };
  if (!prefs || !draft)
    return (
      <RequestFeedback
        loading={preferences.loading}
        error={preferences.error}
        onRetry={() => void preferences.load()}
      />
    );
  return (
    <>
      <Section footer={t("onboardingNotificationsEditLater")}>
        {ONBOARDING_CATEGORIES.map((category, position) => (
          <View key={category}>
            {position > 0 ? <Separator /> : null}
            <ToggleRow
              label={`${labels[category]} · ${t("emailLabel")}`}
              value={draft[category] === true}
              disabled={decide.busy || onboardingEmailLocked(prefs, category)}
              onChange={(on) => setDraft((current) => current && { ...current, [category]: on })}
            />
          </View>
        ))}
      </Section>
      <Failure error={decide.error} retrying={decide.busy} />
      <ActionButton
        label={t("onboardingContinue")}
        variant="filled"
        busy={decide.busy}
        onPress={() =>
          void decide.answer("complete", async () => {
            emitNotificationPreferenceChange(await completeNotificationOnboarding(prefs, draft));
          })
        }
      />
      <ActionButton
        label={t("onboardingSkip")}
        disabled={decide.busy}
        onPress={() => void decide.answer("skip")}
      />
    </>
  );
}
