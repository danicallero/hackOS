import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { ActivityBackdrop, ActivityHero } from "@/components/activity-hero";
import { ErrorToast } from "@/components/error-toast";
import { FormCard, RisingFormCard } from "@/components/form-card";
import { BACKDROP_INK } from "@/components/form-ink";
import { EmptyState, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { RequestFeedback } from "@/components/RequestFeedback";
import { GlassSection, OptionRow, SwitchRow } from "@/components/schedule-form-parts";
import { SymbolView } from "@/components/symbol";
import { alert } from "@/lib/alert";
import {
  filterRequests,
  type HelpChallenge,
  type HelpRequest,
  type HelpTopic,
  helpMutation,
  type RequestFilters,
  type RequestSort,
  sortRequests,
  validHelpRequest,
} from "@/lib/help-desk";
import { useHelpListPrefs } from "@/lib/help-list-prefs";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { has } from "@/lib/tabs";
import { useHelpDraftGuard } from "@/lib/use-help-draft-guard";
import { type HelpResource, useHelpResource } from "@/lib/use-help-resource";
import { helpClosedText, useHelpSchedule } from "@/lib/use-help-schedule";
import { colors, space, type } from "@/theme";
import { useChallengePicker, useTopicPicker } from "./primitives";
import { HelpRowsSkeleton } from "./row-skeleton";
import { HELP_STATUS, HelpGroup, RequestRow } from "./rows";
import { HELP_DESK_TINT, HelpGlassInk } from "./surface";

/**
 * Server-backed request list: the caller's own requests (Active, Closed), or the helper view
 * split into Claimed by you, Claimed, Available (open) and Closed.
 * The owner loads the resource so its pull-to-refresh and the list share one request.
 */
export function HelpRequestList({
  own,
  resource,
  filters = { statuses: [], challengeIds: [] },
  sort = null,
  groupBy = "status",
  totals,
  hasMore = false,
  onClearFilters,
}: {
  own: boolean;
  resource: Pick<HelpResource<{ requests: HelpRequest[] }>, "data" | "loading" | "error" | "load">;
  filters?: RequestFilters;
  sort?: RequestSort | null;
  groupBy?: "status" | "challenge";
  /** Server counts of sections whose pages are not all loaded yet. */
  totals?: { available: number; closed: number };
  /** More pages exist: an empty filtered list is not yet "no results". */
  hasMore?: boolean;
  onClearFilters?: () => void;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const { me } = useMeContext();
  const { prefs, update } = useHelpListPrefs(own ? "mine" : "help");
  const collapsed = new Set(prefs.collapsed);
  const toggleSection = (key: string) => {
    const next = collapsed.has(key)
      ? prefs.collapsed.filter((item) => item !== key)
      : [...prefs.collapsed, key];
    update({ collapsed: next });
  };
  const result = resource;
  const all = result.data?.requests;
  const requests = all ? sortRequests(filterRequests(all, filters), sort) : undefined;
  const live = requests?.filter((request) => !HELP_STATUS[request.status].closed) ?? [];
  const closed = requests?.filter((request) => HELP_STATUS[request.status].closed) ?? [];
  // Challenges alphabetically, requests without one last; each keeps the chosen order.
  const byChallenge = [
    ...(requests ?? [])
      .reduce((groups, request) => {
        const key = request.challenge ? `challenge:${request.challenge.id}` : "challenge:none";
        const title = request.challenge?.name ?? t("helpNoChallenge");
        const entry = groups.get(key);
        if (entry) entry.items.push(request);
        else groups.set(key, { key, title, items: [request], none: !request.challenge });
        return groups;
      }, new Map<string, { key: string; title: string; items: HelpRequest[]; none: boolean }>())
      .values(),
  ].sort((a, b) => Number(a.none) - Number(b.none) || a.title.localeCompare(b.title));
  const viewerId = me?.id;
  const claimedByYou = live.filter(
    (request) =>
      request.status === "claimed" &&
      viewerId != null &&
      request.claim?.helper?.userId === viewerId,
  );
  const claimed = live.filter(
    (request) =>
      request.status === "claimed" &&
      (viewerId == null || request.claim?.helper?.userId !== viewerId),
  );
  const available = live.filter((request) => request.status === "open");
  const group = (sectionKey: string, items: HelpRequest[], title: string, count?: number) => (
    <HelpGroup
      key={sectionKey}
      title={title}
      count={count ?? items.length}
      expanded={!collapsed.has(sectionKey)}
      onToggle={() => toggleSection(sectionKey)}
    >
      {items.map((request) => (
        <RequestRow
          key={request.id}
          request={request}
          own={own}
          onPress={() =>
            router.push({
              pathname: "/help-desk/request/[id]",
              params: { id: request.id },
            })
          }
        />
      ))}
    </HelpGroup>
  );
  return (
    <View style={{ gap: space.xl }}>
      {result.loading && !result.data ? <HelpRowsSkeleton avatar={!own} /> : null}
      <RequestFeedback compact error={result.error} onRetry={() => void result.load()} />
      {requests?.length === 0 && !hasMore ? (
        all?.length ? (
          <NoResultsState onClear={onClearFilters} />
        ) : (
          <EmptyState icon="hand.raised" title={t("helpNoRequests")} />
        )
      ) : null}
      {groupBy === "challenge" ? (
        byChallenge.map(({ key, title, items }) => group(key, items, title))
      ) : own ? (
        live.length ? (
          group("active", live, t("helpActiveSection"))
        ) : null
      ) : (
        <>
          {claimedByYou.length
            ? group("claimedByYou", claimedByYou, t("helpClaimedByYouSection"))
            : null}
          {claimed.length ? group("claimed", claimed, t("helpClaimedSection")) : null}
          {available.length
            ? group("available", available, t("helpAvailableSection"), totals?.available)
            : null}
        </>
      )}
      {groupBy === "status" && closed.length
        ? group("closed", closed, t("helpClosedSection"), totals?.closed)
        : null}
    </View>
  );
}

/** H64: the creator card (Close / Send) for the caller's own request, with categories or Other. */
export function NewHelpRequestScreen() {
  const { t, language } = useLocale();
  const router = useRouter();
  // `edit` is the id of an open request being replaced (PATCH); it moves to the end of the queue.
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const { me } = useMeContext();
  const allowed = has(me?.capabilities ?? [], CAPABILITIES.HELPDESK_REQUEST);
  // Only creating is closed outside the opening hours; editing an open request keeps working.
  const hours = useHelpSchedule(allowed && !edit);
  const existing = useHelpResource<HelpRequest>(
    edit ? `/api/helpdesk/requests/${encodeURIComponent(edit)}` : null,
  );
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [topics, setTopics] = useState<HelpTopic[]>([]);
  const [challenge, setChallenge] = useState<HelpChallenge | null>(null);
  const [preferSponsor, setPreferSponsor] = useState(false);
  const other = topics.length === 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [dismissedError, setDismissedError] = useState<Error | null>(null);
  const [created, setCreated] = useState<number | null>(null);
  const prefilled = useRef(false);
  useEffect(() => {
    const request = existing.data;
    if (!request || prefilled.current) return;
    prefilled.current = true;
    setDescription(request.description);
    setLocation(request.location);
    setTopics(request.topics);
    setChallenge(request.challenge);
    setPreferSponsor(request.preferSponsor);
  }, [existing.data]);
  const changeTopics = useCallback((next: HelpTopic[]) => setTopics(next), []);
  const changeChallenge = useCallback((next: HelpChallenge | null) => {
    setChallenge(next);
    if (!next) setPreferSponsor(false);
  }, []);
  const original = existing.data;
  const dirty = edit
    ? !!original &&
      (description !== original.description ||
        location !== original.location ||
        preferSponsor !== original.preferSponsor ||
        challenge?.id !== original.challenge?.id ||
        topics.map((topic) => topic.id).join() !== original.topics.map((topic) => topic.id).join())
    : !!description || !!location || topics.length > 0 || challenge !== null || preferSponsor;
  useHelpDraftGuard(!created && dirty, busy);
  useEffect(() => {
    if (created && edit) router.back();
    else if (created)
      router.replace({ pathname: "/help-desk/request/[id]", params: { id: created } });
  }, [created, edit, router]);
  // An edit needs the saved request to compare with: without it the form would PATCH blanks,
  // and an unchanged edit would only push the request to the back of the queue.
  const editReady = !edit || (!!original && dirty);
  const valid =
    validHelpRequest(description, location, topics, other) && editReady && !hours.closed;
  async function submit() {
    if (busy || !valid) return;
    if (edit) {
      // A saved edit sends the request to the back of the queue: confirm before sending.
      alert(t("helpEdit"), t("helpEditConfirm"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("helpEditSend"), isPreferred: true, onPress: () => void send() },
      ]);
      return;
    }
    await send();
  }
  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (edit) {
        await helpMutation<HelpRequest>(
          `/api/helpdesk/requests/${encodeURIComponent(edit)}`,
          {
            description: description.trim(),
            location: location.trim(),
            topicIds: topics.map((topic) => topic.id),
            other,
            challengeId: challenge?.id ?? null,
            preferSponsor,
          },
          "PATCH",
        );
        setCreated(Number(edit));
        return;
      }
      const request = await helpMutation<HelpRequest>("/api/helpdesk/requests", {
        description: description.trim(),
        location: location.trim(),
        topicIds: topics.map((topic) => topic.id),
        other,
        ...(challenge ? { challengeId: challenge.id } : {}),
        preferSponsor,
      });
      setCreated(request.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      setBusy(false);
    }
  }
  const topicPicker = useTopicPicker({ selected: topics, onChange: changeTopics, maximum: 5 });
  const challengePicker = useChallengePicker({ selected: challenge, onChange: changeChallenge });
  const toast = error && error !== dismissedError ? error : null;
  return (
    <RisingFormCard dirty={dirty} onClosed={() => router.back()}>
      <FormCard
        ambient={
          <>
            <ActivityBackdrop dark rich type={HELP_DESK_TINT} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
              <ActivityHero dark showSymbol={false} type={HELP_DESK_TINT} />
            </View>
          </>
        }
        headerBackdrop={<ActivityBackdrop dark rich type={HELP_DESK_TINT} />}
        notice={(top) =>
          toast ? (
            <ErrorToast
              error={{ message: toast.message || t("helpSaveError") }}
              onDismiss={() => setDismissedError(toast)}
              top={top}
            />
          ) : null
        }
        onClose={() => router.back()}
        onSave={() => void submit()}
        saveDisabled={!valid || busy}
        saveLabel={t(edit ? "helpSaveEdit" : "helpSend")}
        saving={busy}
        title={t(edit ? "helpEdit" : "helpRequest")}
      >
        <HelpGlassInk>
          {!allowed ? (
            <Text style={{ ...type.subhead, color: BACKDROP_INK.label }}>{t("helpNoAccess")}</Text>
          ) : edit && !original ? (
            <RequestFeedback
              loading={existing.loading && !existing.error}
              error={existing.error}
              onRetry={() => void existing.load()}
            />
          ) : (
            <>
              {hours.closed ? (
                <GlassSection>
                  <View
                    style={{
                      alignItems: "center",
                      flexDirection: "row",
                      gap: space.md,
                      padding: space.lg,
                    }}
                  >
                    <SymbolView
                      accessible={false}
                      name="clock"
                      size={20}
                      tintColor={BACKDROP_INK.secondaryLabel}
                    />
                    <Text style={{ ...type.subhead, color: BACKDROP_INK.label, flex: 1 }}>
                      {helpClosedText(hours.schedule, language, t)}
                    </Text>
                  </View>
                </GlassSection>
              ) : null}
              <GlassSection>
                <FormField
                  label={t("helpDetails")}
                  value={description}
                  onChange={setDescription}
                  maxLength={500}
                  multiline
                  disabled={busy}
                />
                <Separator inset={space.lg} />
                <FormField
                  label={t("helpLocation")}
                  value={location}
                  onChange={setLocation}
                  maxLength={120}
                  disabled={busy}
                />
              </GlassSection>
              <GlassSection>
                <OptionRow
                  icon="tag"
                  label={t("helpCategories")}
                  muted={topics.length === 0}
                  onPress={busy ? undefined : topicPicker.open}
                  value={
                    topics.length ? topics.map((topic) => topic.name).join(", ") : t("helpOther")
                  }
                />
                <Separator inset={space.lg + 32} />
                <OptionRow
                  icon="flag"
                  label={t("helpChallenge")}
                  muted={!challenge}
                  onPress={busy ? undefined : challengePicker.open}
                  value={challenge?.name ?? t("helpNoChallenge")}
                />
              </GlassSection>
              <View style={{ gap: space.sm }}>
                <GlassSection>
                  <SwitchRow
                    icon="building.2"
                    label={t("helpPreferSponsor")}
                    value={preferSponsor && !!challenge}
                    disabled={busy || !challenge}
                    onChange={setPreferSponsor}
                  />
                </GlassSection>
                <Text
                  style={{
                    ...type.footnote,
                    color: BACKDROP_INK.secondaryLabel,
                    paddingHorizontal: space.lg,
                  }}
                >
                  {t("helpPreferSponsorNote")}
                </Text>
              </View>
            </>
          )}
        </HelpGlassInk>
      </FormCard>
    </RisingFormCard>
  );
}

/** A borderless field of the creator's grouped card, painted for the backdrop. */
function FormField({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
  disabled?: boolean;
}) {
  return (
    <View
      style={{
        justifyContent: multiline ? "flex-start" : "center",
        minHeight: multiline ? 120 : 56,
        paddingHorizontal: space.lg,
        paddingVertical: multiline ? space.md : 0,
      }}
    >
      <TextInput
        accessibilityLabel={label}
        editable={!disabled}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={BACKDROP_INK.tertiaryLabel}
        selectionColor={colors.onBackdrop}
        style={{
          ...type.body,
          color: BACKDROP_INK.label,
          minHeight: 44,
          padding: 0,
          textAlignVertical: multiline ? "top" : "center",
        }}
        value={value}
      />
    </View>
  );
}
