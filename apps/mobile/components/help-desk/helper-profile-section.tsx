import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { MenuView } from "@/components/app-menu";
import { DateTimeField } from "@/components/date-time-field";
import { MenuRow, Section, Separator, ToggleRow } from "@/components/native-ui";
import { NavRow } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ModalSheet } from "@/components/sheet-scaffold";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import type { DirectoryEntry } from "@/lib/directory";
import { showError } from "@/lib/error-toast";
import { eventDayKey } from "@/lib/event-time";
import {
  type AvailabilityInterval,
  dayLabel,
  type HelpTopic,
  type MyHelperProfile,
  type PlanDay,
  planDays,
  slotInterval,
  validAvailability,
} from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { colors } from "@/theme";
import { AppText } from "../app-text";
import { AvailabilityTimeline } from "./availability-timeline";
import { TopicField } from "./primitives";

const HOUR = 3_600_000;

type AlertScope = "all" | "own" | "some";

interface Draft {
  label: string;
  index: number | null;
  startsAt: Date;
  endsAt: Date;
}

/** H61, H62. */
export function HelperProfileSection({
  onProfileChange,
}: {
  onProfileChange?: (profile: MyHelperProfile<DirectoryEntry>) => void;
} = {}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const [profile, setProfile] = useState<MyHelperProfile<DirectoryEntry> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const latest = useRef<{
    profile: MyHelperProfile<DirectoryEntry> | null;
    saveProfile: (
      published: boolean,
      topics: HelpTopic[],
      challengeIds?: number[],
    ) => Promise<boolean>;
  }>({ profile: null, saveProfile: async () => false });

  const load = useCallback(async () => {
    setError(null);
    try {
      setProfile(await apiFetch<MyHelperProfile<DirectoryEntry>>("/api/me/helper-profile"));
    } catch (cause) {
      setError(toError(cause));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    if (profile) onProfileChange?.(profile);
  }, [profile, onProfileChange]);

  // Saves are optimistic (no disabled or faded controls while one is in flight, so
  // toggling never flickers); the server's answer replaces the guess, and only
  // the latest answer counts when several are in flight.
  const sequence = useRef(0);
  async function save(
    optimistic: Partial<MyHelperProfile<DirectoryEntry>>,
    request: () => Promise<MyHelperProfile<DirectoryEntry>>,
  ): Promise<boolean> {
    const previous = latest.current.profile;
    const ticket = ++sequence.current;
    if (previous) setProfile({ ...previous, ...optimistic });
    try {
      const saved = await request();
      if (ticket === sequence.current) setProfile(saved);
      return true;
    } catch (cause) {
      if (ticket === sequence.current && previous) setProfile(previous);
      showFailure(cause, apiErrorText(cause, t, t("changesNotSaved")), () => {
        void save(optimistic, request);
      });
      return false;
    }
  }
  const saveProfile = (published: boolean, topics: HelpTopic[], challengeIds?: number[]) =>
    save(
      {
        published,
        topics,
        ...(challengeIds === undefined
          ? {}
          : {
              challengeIds,
              challenges: (latest.current.profile?.challengeOptions ?? []).filter((option) =>
                challengeIds.includes(option.id),
              ),
            }),
      },
      () =>
        apiMutation<MyHelperProfile<DirectoryEntry>>(
          "/api/me/helper-profile",
          {
            published,
            topicIds: topics.map((topic) => topic.id),
            ...(challengeIds === undefined ? {} : { challengeIds }),
          },
          "PUT",
        ),
    );
  /** H66: one choice over the stored pair; "some" keeps the stored list for the picker. */
  const saveAlertScope = (scope: AlertScope) => {
    const ownChallengesOnly = scope === "own";
    const challengeIds = scope === "all" ? [] : undefined;
    return save(
      { ownChallengesOnly, ...(challengeIds ? { challengeIds, challenges: [] } : {}) },
      () => {
        const current = latest.current.profile;
        return apiMutation<MyHelperProfile<DirectoryEntry>>(
          "/api/me/helper-profile",
          {
            published: current?.published ?? false,
            topicIds: (current?.topics ?? []).map((topic) => topic.id),
            ownChallengesOnly,
            ...(challengeIds ? { challengeIds } : {}),
          },
          "PUT",
        );
      },
    );
  };
  const saveAvailability = (intervals: AvailabilityInterval[]) =>
    save({ availability: intervals }, () =>
      apiMutation<MyHelperProfile<DirectoryEntry>>(
        "/api/me/helper-profile/availability",
        { intervals },
        "PUT",
      ),
    );

  // TopicField reports the picker's selection from an effect, so the callback
  // stays stable and ignores a selection equal to the saved one (no save loop).
  latest.current = { profile, saveProfile };
  const changeTopics = useCallback((topics: HelpTopic[]) => {
    const current = latest.current.profile;
    if (!current) return;
    const ids = (list: HelpTopic[]) => list.map((topic) => topic.id).join(",");
    if (ids(topics) === ids(current.topics)) return;
    void latest.current.saveProfile(current.published, topics, current.challengeIds);
  }, []);

  if (!profile?.eligible) {
    return error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null;
  }
  const scope: AlertScope = profile.ownChallengesOnly
    ? "own"
    : profile.challenges.length > 0
      ? "some"
      : "all";
  const scopes: AlertScope[] = [
    "all",
    ...(profile.company ? (["own"] as const) : []),
    ...(profile.challengeOptions.length > 0 ? (["some"] as const) : []),
  ];
  const scopeLabel = (option: AlertScope) =>
    option === "own"
      ? t("helpDeskAlertOwn", { company: profile.company ?? "" })
      : t(option === "some" ? "helpDeskAlertSome" : "helpDeskAlertAll");
  // The row has half its width for the value, so it names only what the full label adds.
  const scopeValue = (option: AlertScope) =>
    option === "own"
      ? (profile.company ?? "")
      : t(option === "some" ? "helpAlertSomeShort" : "helpDeskAlertAll");
  const intervals = profile.availability;
  const window = profile.suggestedInterval;
  const days = planDays(window, intervals, language);

  function openNew(day: PlanDay, minute: number | null) {
    // The day's plus continues after what is already stated, else starts at the usual hour.
    const last = day.ranges[day.ranges.length - 1];
    const interval =
      minute === null
        ? (() => {
            const start = Math.max(
              last ? Date.parse(last.interval.endsAt) + HOUR : day.anchor.getTime(),
              window ? Date.parse(window.startsAt) : 0,
            );
            return {
              startsAt: new Date(start).toISOString(),
              endsAt: new Date(start + 2 * HOUR).toISOString(),
            };
          })()
        : slotInterval(day.key, minute, intervals, window?.startsAt);
    setDraft({
      label: day.label,
      index: null,
      startsAt: new Date(interval.startsAt),
      endsAt: new Date(interval.endsAt),
    });
  }
  function openExisting(index: number) {
    const interval = intervals[index];
    if (!interval) return;
    setDraft({
      label: dayLabel(interval.startsAt, language),
      index,
      startsAt: new Date(interval.startsAt),
      endsAt: new Date(interval.endsAt),
    });
  }
  function commit(next: AvailabilityInterval[]) {
    if (!validAvailability(next)) {
      showError(t("helpInvalidInterval"));
      return;
    }
    // Nobody is available before the hacking time (H62).
    if (window && next.some((item) => Date.parse(item.startsAt) < Date.parse(window.startsAt))) {
      showError(t("helpDeskIntervalBeforeHacking"));
      return;
    }
    setBusy(true);
    void saveAvailability(next).then((saved) => {
      setBusy(false);
      if (saved) setDraft(null);
    });
  }
  function commitDraft() {
    if (!draft) return;
    commit([
      ...intervals.filter((_, index) => index !== draft.index),
      { startsAt: draft.startsAt.toISOString(), endsAt: draft.endsAt.toISOString() },
    ]);
  }
  const endsNextDay =
    draft !== null && eventDayKey(draft.endsAt) !== eventDayKey(draft.startsAt)
      ? dayLabel(draft.endsAt.toISOString(), language)
      : null;

  return (
    <>
      <Section title={t("helpDesk")}>
        <ToggleRow
          label={t("helpMentorAvailable")}
          value={profile.published}
          onChange={(published) => void saveProfile(published, profile.topics)}
        />
        {scopes.length > 1 ? (
          <>
            <Separator inset={16} />
            <MenuRow
              label={t("helpAlertScope")}
              value={scopeValue(scope)}
              accessibilityLabel={`${t("helpAlertScope")}, ${scopeLabel(scope)}`}
              menu={(trigger) => (
                <MenuView
                  accessibilityLabel={`${t("helpAlertScope")}, ${scopeLabel(scope)}`}
                  style={{ maxWidth: "100%" }}
                  actions={scopes.map((option) => ({
                    id: option,
                    title: scopeLabel(option),
                    state: option === scope ? "on" : "off",
                  }))}
                  onPressAction={({ nativeEvent }) => {
                    const chosen = scopes.find((option) => option === nativeEvent.event);
                    if (!chosen || chosen === scope) return;
                    if (chosen === "some") {
                      if (profile.ownChallengesOnly) void saveAlertScope("some");
                      router.push("/help-helper-challenges");
                    } else void saveAlertScope(chosen);
                  }}
                >
                  {trigger}
                </MenuView>
              )}
            />
          </>
        ) : null}
        {scope === "some" ? (
          <>
            <Separator inset={16} />
            <NavRow
              title={t("helpChallengeAlerts")}
              value={profile.challenges.map((challenge) => challenge.name).join(", ")}
              onPress={() => router.push("/help-helper-challenges")}
            />
          </>
        ) : null}
      </Section>
      <Section>
        <TopicField selected={profile.topics} onChange={changeTopics} maximum={20} allowAdd />
      </Section>
      <Section title={t("helpHoursTitle")}>
        <AvailabilityTimeline
          days={days}
          intervals={intervals}
          notBefore={window?.startsAt}
          onAdd={openNew}
          onEdit={openExisting}
        />
      </Section>
      {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
      <ModalSheet
        visible={draft !== null}
        title={draft?.label ?? ""}
        closes="cancel"
        closeDisabled={busy}
        onClose={() => setDraft(null)}
        action={{
          icon: "checkmark",
          label: t("save"),
          prominent: true,
          busy,
          onPress: commitDraft,
        }}
      >
        {draft ? (
          <Section>
            <RangeRow
              range={draft}
              onChange={(patch) => setDraft({ ...draft, ...patch })}
              endsNextDay={endsNextDay}
            />
            {draft.index !== null ? (
              <>
                <Separator inset={16} />
                <NavRow
                  destructive
                  title={t("helpRemoveInterval")}
                  disabled={busy}
                  onPress={() => commit(intervals.filter((_, index) => index !== draft.index))}
                />
              </>
            ) : null}
          </Section>
        ) : null}
      </ModalSheet>
    </>
  );
}

/**
 * One stretch by clock. An end at or before the start means the next day, so a
 * night shift needs no date field; the day it then ends on is shown beside it.
 */
function RangeRow({
  range,
  onChange,
  endsNextDay,
}: {
  range: { startsAt: Date; endsAt: Date };
  onChange: (patch: Partial<{ startsAt: Date; endsAt: Date }>) => void;
  endsNextDay: string | null;
}) {
  const { t } = useLocale();
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        justifyContent: "space-between",
        minHeight: 50,
        paddingHorizontal: 16,
        paddingVertical: 8,
      }}
    >
      <DateTimeField
        timeOnly
        value={range.startsAt}
        onChange={(startsAt) => {
          // Moving the start keeps the duration, as Calendar does.
          const length = range.endsAt.getTime() - range.startsAt.getTime();
          onChange({ startsAt, endsAt: new Date(startsAt.getTime() + length) });
        }}
        dateAccessibilityLabel={t("helpStart")}
        timeAccessibilityLabel={t("helpStart")}
      />
      <Text style={{ color: colors.secondaryLabel }}>–</Text>
      <DateTimeField
        timeOnly
        value={range.endsAt}
        onChange={(picked) => {
          let end = picked.getTime();
          const start = range.startsAt.getTime();
          while (end <= start) end += 24 * HOUR;
          while (end - start > 24 * HOUR) end -= 24 * HOUR;
          onChange({ endsAt: new Date(end) });
        }}
        dateAccessibilityLabel={t("helpEnd")}
        timeAccessibilityLabel={t("helpEnd")}
      />
      {endsNextDay ? (
        <AppText variant="footnote" tone="secondary">
          {endsNextDay}
        </AppText>
      ) : null}
    </View>
  );
}
