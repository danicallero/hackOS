import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { MenuView } from "@/components/app-menu";
import { MenuRow, Section, Separator, ToggleRow } from "@/components/native-ui";
import { NavRow } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import type { DirectoryEntry } from "@/lib/directory";
import type { AvailabilityInterval, HelpTopic, MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { publishMentorProfile } from "@/lib/mentor-profile";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { useOptimisticWrites } from "@/lib/use-optimistic-writes";
import { AvailabilityEditor } from "./availability-editor";
import { TopicField } from "./primitives";

type HelperProfile = MyHelperProfile<DirectoryEntry>;
type AlertScope = "all" | "own" | "some";

/** H61, H62. */
export function HelperProfileSection({
  onProfileChange,
}: {
  onProfileChange?: (profile: HelperProfile) => void;
} = {}) {
  const { t } = useLocale();
  const router = useRouter();
  const [stored, setStored] = useState<HelperProfile | null>(null);
  const { value: profile, current, enqueue } = useOptimisticWrites(stored, setStored);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStored(await apiFetch<HelperProfile>("/api/me/helper-profile"));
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

  // Controls never disable or fade while a save is in flight, so toggling never flickers.
  const save = useCallback(
    (
      change: Partial<HelperProfile>,
      send: (target: HelperProfile) => Promise<HelperProfile>,
    ): Promise<boolean> =>
      enqueue({
        key: Object.keys(change).join(),
        apply: (state) => ({ ...state, ...change }),
        send,
        onFailure: (cause) =>
          showFailure(
            cause,
            apiErrorText(cause, t, t("changesNotSaved")),
            () => void save(change, send),
          ),
      }),
    [enqueue, t],
  );
  const saveMentorProfile = useCallback(
    async (published: boolean) => {
      try {
        await publishMentorProfile(published);
      } catch (cause) {
        showFailure(
          cause,
          apiErrorText(cause, t, t("changesNotSaved")),
          () => void saveMentorProfile(current()?.published ?? published),
        );
      }
    },
    [current, t],
  );
  const saveCard = useCallback(
    async (
      change: Partial<HelperProfile>,
      alerts: { ownChallengesOnly?: boolean; challengeIds?: number[] } = {},
    ) => {
      const saved = await save({ ...change, ...alerts }, (target) =>
        apiMutation<HelperProfile>(
          "/api/me/helper-profile",
          {
            published: target.published,
            topicIds: target.topics.map((topic) => topic.id),
            ...alerts,
          },
          "PUT",
        ),
      );
      if (saved && change.published !== undefined) await saveMentorProfile(change.published);
    },
    [save, saveMentorProfile],
  );
  /** H66: one choice over the stored pair; "some" keeps the stored list for the picker. */
  const saveAlertScope = (scope: AlertScope) =>
    saveCard(scope === "all" ? { challenges: [] } : {}, {
      ownChallengesOnly: scope === "own",
      ...(scope === "all" ? { challengeIds: [] } : {}),
    });
  const saveAvailability = (intervals: AvailabilityInterval[]) =>
    save({ availability: intervals }, () =>
      apiMutation<HelperProfile>("/api/me/helper-profile/availability", { intervals }, "PUT"),
    );

  // TopicField reports the picker's selection from an effect, so the callback
  // stays stable and ignores a selection equal to the saved one (no save loop).
  const changeTopics = useCallback(
    (topics: HelpTopic[]) => {
      const shown = current();
      if (!shown) return;
      const ids = (list: HelpTopic[]) => list.map((topic) => topic.id).join(",");
      if (ids(topics) !== ids(shown.topics)) void saveCard({ topics });
    },
    [current, saveCard],
  );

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
  return (
    <>
      <Section title={t("helpDesk")}>
        <ToggleRow
          label={t("helpMentorAvailable")}
          value={profile.published}
          onChange={(published) => void saveCard({ published })}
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
      {/* H62: hours belong to the event's days, so there are none to state before it has dates. */}
      {profile.suggestedInterval || profile.availability.length > 0 ? (
        <Section title={t("helpHoursTitle")}>
          <AvailabilityEditor
            intervals={profile.availability}
            window={profile.suggestedInterval}
            onSave={saveAvailability}
          />
        </Section>
      ) : null}
      {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
    </>
  );
}
