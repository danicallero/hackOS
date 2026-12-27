import { announcementLacksDestination } from "@hackos/shared/announcement-form";
import { useEffect, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { AnnouncementFormModal, announcementToForm } from "@/components/announcement-form-modal";
import { ListFooter } from "@/components/list-footer";
import { EmptyState, Section, Separator, StatusPill } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScheduleSwipeRow } from "@/components/schedule-swipe-row";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { TitleLine } from "@/components/title-line";
import { TitledPage } from "@/components/titled-page";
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
import { formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { useCachedApi } from "@/lib/use-cached-api";
import { useInfiniteList, usePageWindow } from "@/lib/use-infinite-list";
import { colors, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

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

/** H50. */
export function ManageAnnouncementsView() {
  const [formOpen, setFormOpen] = useState<"create" | number | null>(null);
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t, language } = useLocale();
  const eventZone = useEventTimeZone();
  const { me } = useMeContext();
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
        if (!cancelled) setEditError(toError(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [formOpen, editAttempt]);

  async function submitForm(values: AnnouncementInput) {
    if (formOpen === "create") {
      await createAnnouncement(values);
    } else if (typeof formOpen === "number") {
      await updateAnnouncement(formOpen, values);
    }
    setFormOpen(null);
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
    alert(t("announcementDeleteConfirmTitle"), t("cantBeUndone"), [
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
      <TitledPage
        title={t("notificationsAnnouncements")}
        testID="announcements-scroll"
        onRefresh={load}
        onEndReached={list.onEndReached}
        back="/others/notification-settings"
        actions={[
          {
            icon: "plus",
            label: t("announcementAdd"),
            prominent: true,
            onPress: () => setFormOpen("create"),
          },
        ]}
      >
        <StaleDataBanner updatedAt={staleSince} />

        {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
        {loading && !data ? <RequestFeedback loading /> : null}

        {!loading && !error && items.length === 0 ? (
          <EmptyState
            icon="megaphone.fill"
            art="megaphone"
            title={t("announcementEmptyTitle")}
            action={{
              label: t("announcementAdd"),
              onPress: () => setFormOpen("create"),
            }}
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
                    onEdit={editable ? () => setFormOpen(item.id) : undefined}
                    onDelete={() => confirmDelete(item)}
                  >
                    <View
                      style={{
                        backgroundColor: colors.surface,
                        gap: 6,
                        paddingHorizontal: 16,
                        paddingVertical: space.md,
                      }}
                    >
                      <TitleLine
                        trailing={
                          status !== "expired" && announcementLacksDestination(item) ? (
                            <StatusPill tone="warning">{t("announcementNoDestination")}</StatusPill>
                          ) : status === "scheduled" ? (
                            <StatusPill tone="warning">{statusLabel(status, t)}</StatusPill>
                          ) : (
                            <Text
                              style={{
                                color: colors.secondaryLabel,
                                fontSize: type.caption.fontSize,
                              }}
                            >
                              {statusLabel(status, t)}
                            </Text>
                          )
                        }
                      >
                        <Text
                          selectable={accessibilityText || SELECTABLE_WHEN_CUT}
                          numberOfLines={accessibilityText ? undefined : 1}
                          style={{
                            color: colors.label,
                            fontSize: type.callout.fontSize,
                            fontWeight: "600",
                          }}
                        >
                          {item.title}
                        </Text>
                      </TitleLine>
                      <Text
                        selectable={SELECTABLE_WHEN_CUT}
                        numberOfLines={2}
                        style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
                      >
                        {item.body}
                      </Text>
                      <Text
                        style={{ color: colors.secondaryLabel, fontSize: type.caption.fontSize }}
                      >
                        {formatEventTime(
                          item.created_at,
                          language,
                          { day: "numeric", month: "short" },
                          eventZone,
                        )}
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
      </TitledPage>

      {formOpen === "create" ? (
        <AnnouncementFormModal visible onClose={() => setFormOpen(null)} onSubmit={submitForm} />
      ) : typeof formOpen === "number" ? (
        <AnnouncementFormModal
          visible
          onClose={() => setFormOpen(null)}
          initial={editTarget?.id === formOpen ? announcementToForm(editTarget) : undefined}
          initialRecipients={editTarget?.id === formOpen ? editTarget.recipients : undefined}
          announcementId={formOpen}
          placeholder={
            editTarget?.id === formOpen ? undefined : (
              <RequestFeedback
                loading={!editError}
                error={editError}
                onRetry={() => setEditAttempt((current) => current + 1)}
              />
            )
          }
          onSubmit={submitForm}
        />
      ) : null}
    </>
  );
}
