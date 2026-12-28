"use client";

// H50/H51: every signed-in user has an inbox, so no capability gate.

import {
  ACTIVITY_KINDS,
  activityKindPluralKey,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import {
  channelEnabled,
  emailLocked,
  PROMOTIONAL_CATEGORY,
} from "@hackos/shared/notification-channels";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { DisclosureButton, DisclosureRegion } from "@/components/common/disclosure-button";
import { Dot } from "@/components/common/dot";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { PlainButton } from "@/components/common/plain-button";
import { RangePager } from "@/components/common/range-pager";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Spinner } from "@/components/ui/spinner";
import { useHeldList } from "@/hooks/use-held-list";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useNow } from "@/hooks/use-now";
import { notifyNotificationsRead } from "@/hooks/use-unread-count";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import {
  type InboxItem,
  type NotificationChannel,
  notificationsApi,
  type PreferenceOverride,
  type PreferencesResponse,
  STATIC_CATEGORIES,
} from "@/lib/notifications";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { cn } from "@/lib/utils";
import { PromotionalMailSection } from "./promotional-mail-section";

const LIMIT = 20;
const PERSONAL_STREAM = REALTIME_SCOPES.PERSONAL;

function categoryLabelMap(t: Translate): Record<string, string> {
  return {
    helpdesk: t("helpDeskTitle"),
    queue: t("categoryQueueCalls"),
    challenge: t("challenges"),
    announcements: t("announcements"),
    announcement: t("announcements"),
    application: t("categoryApplicationUpdates"),
    schedule: t("categoryReminderChannels"),
  };
}

/** Kinds are free text on rows older than a retired category, so unknown ones show raw (H51). */
function kindLabel(kind: string, t: Translate): string {
  const known = toActivityKind(kind);
  return known ? t(activityKindPluralKey(known)) : kind;
}

function channelLabelMap(t: Translate): Record<NotificationChannel, string> {
  return {
    in_app: t("channelInApp"),
    email: t("email"),
    push: t("channelPush"),
  };
}

/** Must match DEFAULT_CHANNELS in the API's notifications service. */
const REMINDER_DEFAULT_CHANNELS: NotificationChannel[] = ["in_app", "email", "push"];

function payloadField(payload: unknown, key: "subject" | "title" | "body"): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value : null;
}

/** Internal to the notify() pipeline (notifications/templates.ts). */
const HIDDEN_PAYLOAD_KEYS = new Set([
  "subject",
  "title",
  "body",
  "template",
  "vars",
  "recipient",
  "language",
]);

function messageSubject(item: InboxItem, t: Translate, language: Language): string {
  return (
    payloadField(item.payload, "subject") ??
    payloadField(item.payload, "title") ??
    categoryLabel(item.category, [], t, language)
  );
}

function humanizeKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function payloadDetails(payload: unknown): Array<{ key: string; value: string }> {
  if (!payload || typeof payload !== "object") return [];
  return Object.entries(payload as Record<string, unknown>)
    .filter(
      ([key, value]) =>
        // An identifier, such as `actorId`, is for the apps to find what the message is about.
        !HIDDEN_PAYLOAD_KEYS.has(key) &&
        !key.endsWith("Id") &&
        value !== null &&
        value !== undefined,
    )
    .map(([key, value]) => ({
      key: humanizeKey(key),
      value: typeof value === "string" ? value : JSON.stringify(value),
    }));
}

function categoryLabel(
  category: string,
  scheduleItems: PublicScheduleItem[],
  t: Translate,
  language: Language,
): string {
  const labels = categoryLabelMap(t);
  if (labels[category]) return labels[category];
  if (category.startsWith("schedule:type:")) {
    const kind = category.slice("schedule:type:".length);
    return t("reminderKindLabel", { kind: kindLabel(kind, t) });
  }
  if (category.startsWith("schedule:")) {
    const id = Number(category.slice("schedule:".length));
    const item = scheduleItems.find((i) => i.id === id);
    return item
      ? t("activityLabel", { title: resolveScheduleText(item, language).title })
      : t("activityUnavailable", { id });
  }
  return category;
}

export function MessagesTab({ unreadOnly }: { unreadOnly: boolean }) {
  const { t, language } = useLocale();
  const [offset, setOffset] = useState(0);
  const [seenFilter, setSeenFilter] = useState(unreadOnly);
  if (seenFilter !== unreadOnly) {
    setSeenFilter(unreadOnly);
    setOffset(0);
  }
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [deleting, setDeleting] = useState<InboxItem | null>(null);
  const { open: deleteOpen, value: deleted, key: deleteKey } = useOverlayPresence(deleting);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const fetcher = useCallback(
    () => notificationsApi.listInbox({ unread: unreadOnly || undefined, limit: LIMIT, offset }),
    [unreadOnly, offset],
  );

  const { data, loading, error, refetch } = useLiveQuery(
    fetcher,
    PERSONAL_STREAM,
    [EVENTS.USER_NOTIFICATION],
    { queryKey: [unreadOnly, offset], resourceKey: ["notifications", "inbox", unreadOnly, offset] },
  );

  // H50: a message being read stays in the unread list until the filter or page changes.
  const held = useHeldList(data?.items ?? [], (item) => item.id, {
    scope: `${unreadOnly}:${offset}`,
  });

  async function markRead(item: InboxItem) {
    held.hold(item);
    try {
      await notificationsApi.markInboxRead(item.id);
      held.hold({ ...item, read_at: new Date().toISOString() });
      notifyNotificationsRead();
      void refetch();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotMarkRead")), t("toastMarkRead"));
    }
  }

  // Parity with the mobile notifications tab: opening an item marks it read.
  function toggleExpanded(item: InboxItem) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
    if (!item.read_at) void markRead(item);
  }

  async function remove(item: InboxItem) {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await notificationsApi.deleteInbox(item.id);
      notifyNotificationsRead();
      held.release(item.id);
      setDeleting(null);
      void refetch();
    } catch (err) {
      const message = apiErrorText(err, t, t("couldNotDeleteNotification"));
      setDeleteError(message);
      toast.error(message, t("toastDeleteMessage"));
    } finally {
      setDeleteBusy(false);
    }
  }

  const items = held.items;
  const total = data?.total ?? 0;

  return (
    <div className="space-y-4">
      {loading && !data ? (
        <SkeletonRegion>
          <SkeletonRows rows={5} meta />
        </SkeletonRegion>
      ) : error ? (
        <LoadFailure title={t("couldNotLoadInboxTitle")} error={error} onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState art="inbox" title={unreadOnly ? t("noUnreadMessages") : t("noMessagesYet")} />
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => {
            const unread = !item.read_at;
            const subject = messageSubject(item, t, language);
            const body = payloadField(item.payload, "body");
            const helpRequestId =
              item.category === "helpdesk" && item.payload && typeof item.payload === "object"
                ? (item.payload as { requestId?: unknown }).requestId
                : null;
            const helpLink =
              typeof helpRequestId === "number" &&
              Number.isSafeInteger(helpRequestId) &&
              helpRequestId > 0
                ? `/help-desk/requests/${helpRequestId}`
                : null;
            const details = helpLink ? [] : payloadDetails(item.payload);
            const isOpen = expanded.has(item.id);
            return (
              <li key={item.id}>
                <div className="list-row">
                  <PlainButton
                    type="button"
                    onClick={() => toggleExpanded(item)}
                    aria-expanded={isOpen}
                    aria-controls={`message-${item.id}`}
                    className="row-target flex w-full items-start gap-3 py-3 text-left"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <h2
                          className={cn(
                            "min-w-0 wrap-break-word",
                            unread ? "type-subheading" : "type-row-title",
                          )}
                        >
                          {subject}
                          {unread && <Dot className="ms-2 inline-block size-2 align-middle" />}
                        </h2>
                        <time
                          dateTime={item.created_at}
                          className="shrink-0 type-meta tabular-nums"
                        >
                          {formatEventDate(item.created_at, language, "dateTime")}
                        </time>
                      </div>
                      {body && !isOpen && (
                        <p className="line-clamp-2 text-muted-foreground text-sm">{body}</p>
                      )}
                    </div>
                    {isOpen ? (
                      <CaretUpIcon
                        className="mt-1 size-4 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    ) : (
                      <CaretDownIcon
                        className="mt-1 size-4 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    )}
                  </PlainButton>
                </div>

                {isOpen && (
                  <div
                    id={`message-${item.id}`}
                    className="space-y-(--space-within-section) px-(--row-inset) pb-4"
                  >
                    {body && <p className="whitespace-pre-line wrap-break-word text-sm">{body}</p>}
                    {details.length > 0 && (
                      <dl className="grid max-w-xl gap-x-(--space-within-section) gap-y-2 border-t border-border pt-4 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                        {details.map((d) => (
                          <div key={d.key} className="contents">
                            <dt className="text-muted-foreground">{d.key}</dt>
                            <dd className="min-w-0 wrap-break-word">{d.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {helpLink && (
                        <LinkButton variant="outline" href={helpLink}>
                          {t("helpDeskInboxRequest")}
                        </LinkButton>
                      )}
                      <Button
                        variant="outline"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleting(item);
                        }}
                      >
                        <TrashIcon className="size-4" aria-hidden="true" />
                        {t("toastDeleteMessage")}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <RangePager offset={offset} pageSize={LIMIT} total={total} onOffsetChange={setOffset} />

      {deleted && (
        <AlertModal
          key={deleteKey}
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteError(null);
              setDeleting(null);
            }
          }}
          title={t("deleteThisNotification", { subject: messageSubject(deleted, t, language) })}
          description={t("deleteNotificationDesc")}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteAction")}
          destructive
          pending={deleteBusy}
          onConfirm={() => remove(deleted)}
        >
          {deleteError && <ContextualError message={deleteError} />}
        </AlertModal>
      )}
    </div>
  );
}

export function PreferencesTab() {
  const { t, language } = useLocale();
  const channelLabels = channelLabelMap(t);
  const [prefs, setPrefs] = useState<PreferencesResponse | null>(null);
  const [scheduleItems, setScheduleItems] = useState<PublicScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reminderPickerOpen, setReminderPickerOpen] = useState(false);
  const reminderPickerId = useId();
  const [busy, setBusy] = useState(false);
  const [removalStates, setRemovalStates] = useState<
    Record<string, "queued" | "removing" | "failed" | "refused">
  >({});
  const removalQueue = useRef<Array<{ category: string; channels: NotificationChannel[] }>>([]);
  const queuedRemovalCategories = useRef(new Set<string>());
  const processingRemovals = useRef(false);

  // Only filters "still upcoming" items, so a 30 s tick is precise enough.
  const now = useNow(30_000);

  const load = useCallback(async () => {
    try {
      const [prefsRes, scheduleRes] = await Promise.all([
        notificationsApi.getPreferences(),
        logisticsApi.publicSchedule(),
      ]);
      setPrefs(prefsRes);
      setScheduleItems(scheduleRes.items);
    } catch (err) {
      setLoadError(err);
      toast.error(
        apiErrorText(err, t, t("couldNotLoadPreferences")),
        t("toastNotificationSettings"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(category: string, channel: NotificationChannel, enabled: boolean) {
    setBusy(true);
    try {
      const next = await notificationsApi.setPreferences([{ category, channel, enabled }]);
      setPrefs(next);
    } catch (err) {
      toast.error(
        apiErrorText(err, t, t("couldNotSavePreference")),
        t("toastNotificationSettings"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function addReminder(activityId: string) {
    setBusy(true);
    try {
      const items: PreferenceOverride[] = REMINDER_DEFAULT_CHANNELS.map((channel) => ({
        category: `schedule:${activityId}`,
        channel,
        enabled: true,
      }));
      const next = await notificationsApi.setPreferences(items);
      setPrefs(next);
      toast.success(t("reminderAdded"), { compactTitle: t("addReminder") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddReminder")), t("addReminder"));
    } finally {
      setBusy(false);
    }
  }

  async function addKindReminder(kind: string) {
    setBusy(true);
    try {
      const items: PreferenceOverride[] = REMINDER_DEFAULT_CHANNELS.map((channel) => ({
        category: `schedule:type:${kind}`,
        channel,
        enabled: true,
      }));
      const next = await notificationsApi.setPreferences(items);
      setPrefs(next);
      toast.success(t("reminderAdded"), { compactTitle: t("addReminder") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddReminder")), t("addReminder"));
    } finally {
      setBusy(false);
    }
  }

  async function drainRemovalQueue() {
    if (processingRemovals.current) return;
    processingRemovals.current = true;
    while (removalQueue.current.length > 0) {
      const operation = removalQueue.current.shift();
      if (!operation) continue;
      setRemovalStates((current) => ({ ...current, [operation.category]: "removing" }));
      try {
        const items: PreferenceOverride[] = operation.channels.map((channel) => ({
          category: operation.category,
          channel,
          enabled: false,
        }));
        const next = await notificationsApi.setPreferences(items);
        setPrefs(next);
        setRemovalStates((current) => {
          const nextStates = { ...current };
          delete nextStates[operation.category];
          return nextStates;
        });
      } catch (err) {
        setRemovalStates((current) => ({
          ...current,
          [operation.category]: canRetry(err) ? "failed" : "refused",
        }));
        toast.error(apiErrorText(err, t, t("couldNotRemoveReminder")), t("toastRemoveReminder"));
      } finally {
        queuedRemovalCategories.current.delete(operation.category);
      }
    }
    processingRemovals.current = false;
  }

  function enqueueReminderRemoval(category: string, channels: NotificationChannel[]) {
    if (queuedRemovalCategories.current.has(category)) return;
    queuedRemovalCategories.current.add(category);
    setRemovalStates((current) => ({ ...current, [category]: "queued" }));
    removalQueue.current.push({ category, channels });
    void drainRemovalQueue();
  }

  if (loading) {
    return (
      <SkeletonRegion>
        <SkeletonRows rows={5} />
      </SkeletonRegion>
    );
  }

  if (!prefs) {
    return (
      <PageState
        title={t("couldNotLoadPreferences")}
        description={apiErrorText(loadError, t, t("couldNotLoadPreferencesDesc"))}
        error={loadError}
        onRetry={() => load()}
      />
    );
  }

  const enabledReminderCategories = [
    ...new Set(
      prefs.overrides
        .filter((o) => o.enabled && o.category.startsWith("schedule:"))
        .map((o) => o.category),
    ),
  ];
  const individualReminders = enabledReminderCategories.filter(
    (category) => !category.startsWith("schedule:type:"),
  );
  const kindReminders = enabledReminderCategories.filter((category) =>
    category.startsWith("schedule:type:"),
  );

  const upcomingItems = scheduleItems.filter((item) => new Date(item.endsAt).getTime() > now);
  const addableActivities = upcomingItems.filter(
    (item) => !individualReminders.includes(`schedule:${item.id}`),
  );
  const addableKinds = [
    ...new Set([
      ...ACTIVITY_KINDS,
      ...scheduleItems.map((item) => item.type).filter((kind): kind is string => !!kind),
    ]),
  ].filter((kind) => !kindReminders.includes(`schedule:type:${kind}`));
  const pendingRemovalCount = Object.values(removalStates).filter(
    (state) => state === "queued" || state === "removing",
  ).length;

  function enabledFor(category: string, channel: NotificationChannel) {
    return prefs ? channelEnabled(prefs, category, channel) : true;
  }

  const rows: { category: string; label: string; mandatory?: boolean }[] = [
    ...prefs.mandatoryCategories.map((category) => ({
      category,
      label: categoryLabel(category, scheduleItems, t, language),
      mandatory: true,
    })),
    ...STATIC_CATEGORIES.map((category) => ({
      category,
      label: categoryLabel(category, scheduleItems, t, language),
    })),
  ];

  return (
    <div className="space-y-(--page-section-gap)">
      <PageSection prominent title={t("notificationChannels")}>
        <div className="divide-y divide-border">
          {rows.map((row) => {
            const enabledChannels = prefs.channels.filter((channel) =>
              enabledFor(row.category, channel),
            );
            const channelSummary =
              enabledChannels.length > 0
                ? enabledChannels.map((channel) => channelLabels[channel]).join(", ")
                : t("notificationsOff");
            // Queue notices keep in-app and push; only their email can change.
            const choosableChannels = row.mandatory
              ? prefs.channels.filter((channel) => channel === "email")
              : prefs.channels;
            return (
              <div
                key={row.category}
                className="grid gap-x-3 py-2 sm:flex sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                  <p className="type-label">{row.label}</p>
                  {row.mandatory && <span className="type-meta">{t("alwaysOn")}</span>}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      disabled={busy || pendingRemovalCount > 0}
                      className="max-w-full justify-between justify-self-start text-muted-foreground max-sm:px-0"
                    >
                      <span aria-hidden className="min-w-0 whitespace-normal text-end">
                        {channelSummary}
                      </span>
                      <span className="sr-only">
                        {`${channelSummary}: ${t("notificationChannelsFor", { label: row.label })}`}
                      </span>
                      <CaretDownIcon className="size-4 shrink-0" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {choosableChannels.map((channel) => (
                      <DropdownMenuCheckboxItem
                        key={channel}
                        checked={enabledFor(row.category, channel)}
                        disabled={
                          busy ||
                          pendingRemovalCount > 0 ||
                          (channel === "email" && emailLocked(prefs, row.category))
                        }
                        onSelect={(event) => event.preventDefault()}
                        onCheckedChange={(enabled) => toggle(row.category, channel, enabled)}
                      >
                        {channelLabels[channel]}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </div>
      </PageSection>

      <PromotionalMailSection
        enabled={enabledFor(PROMOTIONAL_CATEGORY, "email")}
        disabled={busy || pendingRemovalCount > 0}
        onChange={(enabled) => void toggle(PROMOTIONAL_CATEGORY, "email", enabled)}
      />

      <PageSection
        prominent
        title={t("activeReminders")}
        action={
          <DisclosureButton
            open={reminderPickerOpen}
            controls={reminderPickerId}
            onOpenChange={setReminderPickerOpen}
          >
            {t("addReminder")}
          </DisclosureButton>
        }
      >
        <div className="space-y-4">
          <DisclosureRegion id={reminderPickerId} open={reminderPickerOpen}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <Label id="reminder-activity-label">{t("activityLabelShort")}</Label>
                {addableActivities.length === 0 ? (
                  <EmptyLine>{t("noUpcomingActivities")}</EmptyLine>
                ) : (
                  <EntityCombobox
                    options={addableActivities}
                    value=""
                    getId={(item) => item.id}
                    getLabel={(item) =>
                      `${resolveScheduleText(item, language).title} — ${formatEventDate(item.startsAt, language, "dateTime")}`
                    }
                    onChange={(id) => void addReminder(id)}
                    disabled={busy || pendingRemovalCount > 0}
                    aria-labelledby="reminder-activity-label"
                    placeholder={t("chooseActivity")}
                  />
                )}
              </div>
              <div className="min-w-0 space-y-2">
                <Label id="reminder-kind-label">{t("activityKindLabel")}</Label>
                {addableKinds.length === 0 ? (
                  <EmptyLine>{t("noUpcomingActivityKinds")}</EmptyLine>
                ) : (
                  <EntityCombobox
                    options={addableKinds}
                    value=""
                    getId={(kind) => kind}
                    getLabel={(kind) => kindLabel(kind, t)}
                    onChange={(kind) => void addKindReminder(kind)}
                    disabled={busy || pendingRemovalCount > 0}
                    aria-labelledby="reminder-kind-label"
                    placeholder={t("chooseActivityKind")}
                  />
                )}
              </div>
            </div>
          </DisclosureRegion>
          {pendingRemovalCount > 0 && (
            <Alert icon={<Spinner />}>
              <span className="tabular-nums">
                {t("reminderRemovalProgress", { count: pendingRemovalCount })}
              </span>
            </Alert>
          )}
          {enabledReminderCategories.length === 0 ? (
            <EmptyState art="schedule" inline title={t("noActiveReminders")} />
          ) : (
            <ul className="divide-border divide-y">
              {enabledReminderCategories.map((category) => {
                const label = categoryLabel(category, scheduleItems, t, language);
                const removalState = removalStates[category];
                return (
                  <li
                    key={category}
                    className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block wrap-break-word text-pretty">{label}</span>
                      {(removalState === "failed" || removalState === "refused") && (
                        <span className="text-destructive block text-xs" role="alert">
                          {t("couldNotRemoveReminder")}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {(removalState === "queued" || removalState === "removing") && (
                        <span className="inline-flex items-center gap-(--space-related) type-meta">
                          <Spinner className="size-3.5" />
                          {t(removalState === "queued" ? "removalQueued" : "removingReminder")}
                        </span>
                      )}
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={busy || removalState === "queued" || removalState === "removing"}
                        onClick={() => enqueueReminderRemoval(category, prefs.channels)}
                        loading={busy}
                      >
                        <span aria-hidden>
                          {removalState === "failed" ? t("retry") : t("turnOff")}
                        </span>
                        <span className="sr-only">{`${removalState === "failed" ? t("retry") : t("turnOff")}: ${label}`}</span>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PageSection>
    </div>
  );
}
