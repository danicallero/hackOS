import { announcementLacksDestination } from "@hackos/shared/announcement-form";
import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { AnnouncementFormModal, announcementToForm } from "@/components/announcement-form-modal";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { ListFooter } from "@/components/list-footer";
import { EmptyState, Section, Separator, StatusPill } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScheduleSwipeRow } from "@/components/schedule-swipe-row";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { alert } from "@/lib/alert";
import {
  type AdminAnnouncement,
  type AnnouncementInput,
  createAnnouncement,
  deleteAnnouncement,
  fetchAdminAnnouncements,
  fetchAnnouncement,
  updateAnnouncement,
} from "@/lib/announcements-admin";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { isTransientError } from "@/lib/offline-error";
import { showFailure } from "@/lib/show-failure";
import { useCachedApi } from "@/lib/use-cached-api";
import { useEndReached, useInfiniteList, usePageWindow } from "@/lib/use-infinite-list";
import { colors, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { useParticipantLayout } from "@/theme/layout-participant";

type AnnouncementStatus = "scheduled" | "live" | "expired";

function announcementStatus(a: AdminAnnouncement): AnnouncementStatus {
  const now = Date.now();
  if (a.expires_at && new Date(a.expires_at).getTime() <= now) return "expired";
  if (a.publish_at && new Date(a.publish_at).getTime() > now) return "scheduled";
  return "live";
}

const announcementId = (item: AdminAnnouncement) => item.id;

function statusLabel(status: AnnouncementStatus, t: ReturnType<typeof useLocale>["t"]): string {
  switch (status) {
    case "scheduled":
      return t("dataStatusScheduled");
    case "live":
      return t("statusLive");
    case "expired":
      return t("statusExpired");
  }
}

function statusTone(status: AnnouncementStatus): "warning" | "success" | "neutral" {
  switch (status) {
    case "scheduled":
      return "warning";
    case "live":
      return "success";
    case "expired":
      return "neutral";
  }
}

/**
 * Announcement management (H50), reached from notification settings
 * tab's "Manage" segment when the account holds ANNOUNCEMENTS_MANAGE. Mirrors
 * the Schedule tab's own admin pattern: swipeable rows reveal edit/delete,
 * and both the swipe's edit action and the header's Add button open
 * `AnnouncementFormModal`.
 */
export function ManageAnnouncementsView({
  tabSwitcher,
  androidTopInset,
  formOpen,
  onFormOpenChange,
}: {
  tabSwitcher: ReactNode;
  androidTopInset: number;
  /** "create" | an existing row's id | null — lifted so the header Add button (owned by the parent) can open this view's form. */
  formOpen: "create" | number | null;
  onFormOpenChange: (next: "create" | number | null) => void;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const readable = useParticipantLayout("list");
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const [refreshing, setRefreshing] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminAnnouncement | null>(null);
  const [editError, setEditError] = useState<Error | null>(null);
  const [editAttempt, setEditAttempt] = useState(0);

  const pages = usePageWindow(fetchAdminAnnouncements);
  const resource = useCachedApi(
    `user:${me?.id ?? "unknown"}:admin-announcement-pages`,
    pages.fetcher,
    { enabled: me !== null },
  );
  const list = useInfiniteList({ window: pages, resource, keyOf: announcementId });
  const { data, loading, error, staleSince, load } = resource;
  const items = data?.items ?? [];
  const endReached = useEndReached(list.onEndReached);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void editAttempt;
    if (typeof formOpen !== "number") {
      setEditTarget(null);
      return;
    }
    let cancelled = false;
    setEditError(null);
    void fetchAnnouncement(formOpen)
      .then((full) => {
        if (!cancelled) setEditTarget(full);
      })
      .catch((cause) => {
        if (!cancelled) setEditError(cause instanceof Error ? cause : new Error(String(cause)));
      });
    return () => {
      cancelled = true;
    };
  }, [formOpen, editAttempt]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function submitForm(values: AnnouncementInput) {
    if (formOpen === "create") {
      await createAnnouncement(values);
    } else if (typeof formOpen === "number") {
      await updateAnnouncement(formOpen, values);
    }
    onFormOpenChange(null);
    await load();
  }

  async function removeEntry(item: AdminAnnouncement) {
    try {
      await deleteAnnouncement(item.id);
      await load();
    } catch (cause) {
      showFailure(cause, t("announcementDeleteError"), () => void removeEntry(item));
    }
  }

  function confirmDelete(item: AdminAnnouncement) {
    void haptic("warning");
    alert(t("announcementDeleteConfirmTitle"), t("announcementDeleteConfirmMessage"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("announcementDelete"),
        style: "destructive",
        onPress: () => void removeEntry(item),
      },
    ]);
  }

  return (
    <>
      <ScrollView
        {...endReached}
        testID="announcements-scroll"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          gap: 16,
          paddingVertical: 16,
          ...readable.content,
          paddingBottom: 32,
          paddingTop: 16 + androidTopInset,
        }}
        refreshControl={
          <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
        }
      >
        {tabSwitcher}
        <StaleDataBanner updatedAt={staleSince} />

        {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
        {loading && !data ? <RequestFeedback loading /> : null}

        {!loading && !error && items.length === 0 ? (
          <EmptyState
            icon="megaphone.fill"
            title={t("announcementEmptyTitle")}
            description={t("announcementEmpty")}
          />
        ) : null}

        {items.length ? (
          <Section>
            {items.map((item, index) => {
              const status = announcementStatus(item);
              const editable = status === "scheduled";
              return (
                <View key={item.id}>
                  {index > 0 ? <Separator inset={16} /> : null}
                  <ScheduleSwipeRow
                    enabled
                    editLabel={editable ? t("announcementEdit") : undefined}
                    deleteLabel={t("announcementDelete")}
                    onEdit={editable ? () => onFormOpenChange(item.id) : undefined}
                    onDelete={() => confirmDelete(item)}
                  >
                    <View
                      style={{
                        backgroundColor: colors.surface,
                        gap: 6,
                        paddingHorizontal: 16,
                        paddingVertical: 14,
                      }}
                    >
                      <View style={{ alignItems: "center", flexDirection: "row", gap: 8 }}>
                        <Text
                          selectable
                          numberOfLines={accessibilityText ? undefined : 1}
                          style={{
                            color: colors.label,
                            flex: 1,
                            fontSize: type.callout.fontSize,
                            fontWeight: "600",
                          }}
                        >
                          {item.title}
                        </Text>
                        {status !== "expired" && announcementLacksDestination(item) ? (
                          <StatusPill tone="warning">{t("announcementNoDestination")}</StatusPill>
                        ) : (
                          <StatusPill tone={statusTone(status)}>
                            {statusLabel(status, t)}
                          </StatusPill>
                        )}
                      </View>
                      <Text
                        selectable
                        numberOfLines={2}
                        style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
                      >
                        {item.body}
                      </Text>
                      <Text
                        style={{ color: colors.secondaryLabel, fontSize: type.caption.fontSize }}
                      >
                        {new Date(item.created_at).toLocaleDateString(language, {
                          day: "numeric",
                          month: "short",
                        })}
                      </Text>
                    </View>
                  </ScheduleSwipeRow>
                </View>
              );
            })}
          </Section>
        ) : null}
        <ListFooter
          loading={list.loadingMore}
          error={list.moreError}
          onRetry={() => void list.loadMore()}
        />
      </ScrollView>

      {formOpen === "create" ? (
        <AnnouncementFormModal
          visible
          onClose={() => onFormOpenChange(null)}
          onSubmit={submitForm}
        />
      ) : typeof formOpen === "number" ? (
        <AnnouncementFormModal
          visible
          onClose={() => onFormOpenChange(null)}
          initial={editTarget?.id === formOpen ? announcementToForm(editTarget) : undefined}
          initialRecipients={editTarget?.id === formOpen ? editTarget.recipients : undefined}
          announcementId={formOpen}
          placeholder={
            editTarget?.id === formOpen ? undefined : (
              <RequestFeedback
                loading={!editError}
                error={editError}
                onRetry={
                  isTransientError(editError)
                    ? () => setEditAttempt((current) => current + 1)
                    : undefined
                }
              />
            )
          }
          onSubmit={submitForm}
        />
      ) : null}
    </>
  );
}
