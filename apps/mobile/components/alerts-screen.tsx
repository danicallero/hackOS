import { EVENTS } from "@hackos/shared/events";
import { useRouter, useScrollToTop } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { memo, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform, ScrollView, useColorScheme, View } from "react-native";
import { useNativeGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePullRefresh } from "@/components/app-refresh-control";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { HeaderActions } from "@/components/header-actions";
import { ListFooter } from "@/components/list-footer";
import { EmptyState } from "@/components/native-ui";
import { NotificationRow } from "@/components/notification-row";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScrollGestureBoundary } from "@/components/scroll-gesture-boundary";
import { SkeletonGroup, SkeletonRows } from "@/components/skeleton";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import {
  emitNotificationChange,
  subscribeToCategory,
  subscribeToNotificationChanges,
} from "@/lib/notification-events";
import { type InboxItem, notificationHref } from "@/lib/notification-item";
import { openNotification } from "@/lib/open-notification";
import { subscribeToServerEvent } from "@/lib/server-events";
import { showFailure } from "@/lib/show-failure";
import { useCachedApi } from "@/lib/use-cached-api";
import { useHeldList } from "@/lib/use-held-list";
import { useEndReached, useInfiniteList, usePageWindow } from "@/lib/use-infinite-list";
import { colors, space } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

interface InboxResponse {
  items: InboxItem[];
  total: number;
}

/** The most rows the inbox route answers with. */
const MAX_PAGE = 100;

const itemId = (item: InboxItem) => item.id;

const fetchAll = (offset: number, limit: number, signal?: AbortSignal) =>
  apiFetch<InboxResponse>(`/api/me/notifications?limit=${limit}&offset=${offset}`, { signal });

const fetchUnread = (offset: number, limit: number, signal?: AbortSignal) =>
  apiFetch<InboxResponse>(`/api/me/notifications?limit=${limit}&offset=${offset}&unread=true`, {
    signal,
  });

/** H51: the highlighted row teaches where preferences live. */
export function alertsPreferencesHref() {
  // A fresh `highlightAt` per tap lets Account replay the scroll even when it
  // is already mounted (or focused) and the highlight value is unchanged.
  return {
    pathname: "/(tabs)/others/account",
    params: { highlight: "notifications", highlightAt: String(Date.now()) },
  } as const;
}

/** H51: notification settings live in Account, not in this inbox. */
export default function NotificationsScreen() {
  useColorScheme();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const { t } = useLocale();
  const router = useRouter();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const glassAvailable = isRealLiquidGlassAvailable();
  const filterIcon = unreadOnly ? "envelope.badge.fill" : "envelope.badge";

  const toggleUnread = useCallback(() => {
    void haptic("selection");
    setUnreadOnly((current) => !current);
  }, []);
  const close = useCallback(() => router.dismiss(), [router]);
  // Dismiss first so the Schedule stack does not keep the sheet on top.
  const openPreferences = useCallback(() => {
    router.dismiss();
    router.navigate(alertsPreferencesHref());
  }, [router]);

  return (
    <>
      <HeaderActions
        left={[{ icon: "xmark", label: t("close"), onPress: close }]}
        right={[
          {
            icon: filterIcon,
            label: t("notificationsUnreadOnly"),
            selected: unreadOnly,
            tint: unreadOnly ? colors.accent : undefined,
            onPress: toggleUnread,
          },
          { icon: "gearshape", label: t("notificationsPreferences"), onPress: openPreferences },
        ]}
      />
      <MessagesView
        unreadOnly={unreadOnly}
        headerInset={process.env.EXPO_OS === "ios" && !glassAvailable ? headerHeight : 0}
      />
    </>
  );
}

const MessagesView = memo(function MessagesView({
  unreadOnly,
  headerInset,
}: {
  unreadOnly: boolean;
  headerInset: number;
}) {
  useColorScheme();
  const { t } = useLocale();
  const readable = useParticipantLayout("list");
  const router = useRouter();
  const { me } = useMeContext();
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [readingId, setReadingId] = useState<number | null>(null);
  // Presented as a sheet over the tab bar, so only the home indicator needs clearing.
  const { bottom: bottomInset } = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const notificationScrollGuardEnabled = Platform.OS === "android";
  const notificationScrollGesture = useNativeGesture({ enabled: notificationScrollGuardEnabled });

  useScrollToTop(scrollRef);

  // Two independent caches, both kept warm at once — "unread only" needs to
  // show every unread message (the server's real unread total), not just
  // whatever happens to be on the currently-loaded "all" page, so it can't
  // be a client-side filter. Loading both up front means flipping the bell
  // swaps between two already-fetched datasets instead of triggering a
  // fresh request and a loading flash.
  const allPages = usePageWindow(fetchAll, "", MAX_PAGE);
  const unreadPages = usePageWindow(fetchUnread, "", MAX_PAGE);
  const all = useCachedApi(`user:${me?.id ?? "unknown"}:notifications:all`, allPages.fetcher, {
    enabled: me !== null,
    pollMs: 30_000,
  });
  const unread = useCachedApi(
    `user:${me?.id ?? "unknown"}:notifications:unread`,
    unreadPages.fetcher,
    { enabled: me !== null, pollMs: 30_000 },
  );
  const allList = useInfiniteList({ window: allPages, resource: all, keyOf: itemId });
  const unreadList = useInfiniteList({ window: unreadPages, resource: unread, keyOf: itemId });
  const { data, loading, error, staleSince, load } = unreadOnly ? unread : all;
  const list = unreadOnly ? unreadList : allList;
  const end = useEndReached(list.onEndReached);

  useEffect(() => {
    void all.load();
    void unread.load();
  }, [all.load, unread.load]);

  useEffect(() => {
    const reload = () => {
      void all.load();
      void unread.load();
    };
    const unsubscribeCategory = subscribeToCategory("announcements", reload);
    const unsubscribeChanges = subscribeToNotificationChanges(reload);
    const unsubscribeServer = subscribeToServerEvent(EVENTS.USER_NOTIFICATION, reload);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => {
      unsubscribeCategory();
      unsubscribeChanges();
      unsubscribeServer();
      appStateSubscription.remove();
    };
  }, [all.load, unread.load]);

  function updateBothCaches(itemId: number, update: (row: InboxItem) => InboxItem) {
    for (const cache of [all, unread]) {
      cache.setData((current) =>
        current?.items.some((row) => row.id === itemId)
          ? {
              ...current,
              items: current.items.map((row) => (row.id === itemId ? update(row) : row)),
            }
          : current,
      );
    }
  }

  // H50: what the person reads or marks stays in "unread only" until the filter changes.
  const held = useHeldList(data?.items ?? [], (row) => row.id, {
    scope: unreadOnly ? "unread" : "all",
  });

  /** The unread cache mirrors the server, so a read row leaves it; `held` keeps it on screen. */
  function markReadInCaches(item: InboxItem, readAt: string) {
    held.hold({ ...item, read_at: readAt });
    all.setData((current) =>
      current
        ? {
            ...current,
            items: current.items.map((row) =>
              row.id === item.id ? { ...row, read_at: readAt } : row,
            ),
          }
        : current,
    );
    unread.setData((current) =>
      current?.items.some((row) => row.id === item.id)
        ? {
            total: Math.max(0, current.total - 1),
            items: current.items.filter((row) => row.id !== item.id),
          }
        : current,
    );
  }

  function removeFromBothCaches(itemId: number) {
    for (const cache of [all, unread]) {
      cache.setData((current) =>
        current?.items.some((row) => row.id === itemId)
          ? {
              total: Math.max(0, current.total - 1),
              items: current.items.filter((row) => row.id !== itemId),
            }
          : current,
      );
    }
  }

  async function markRead(item: InboxItem) {
    if (item.read_at) return;
    setReadingId(item.id);
    held.hold(item);
    try {
      const result = await apiFetch<{ id: number; read_at: string }>(
        `/api/me/notifications/${item.id}/read`,
        {
          method: "POST",
        },
      );
      markReadInCaches(item, result.read_at);
      emitNotificationChange();
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("alertsCouldNotUpdate")), () => {
        void markRead(item);
      });
    } finally {
      setReadingId(null);
    }
  }

  async function markUnread(item: InboxItem) {
    if (!item.read_at) return;
    setReadingId(item.id);
    try {
      await apiFetch<{ id: number; read_at: null }>(`/api/me/notifications/${item.id}/unread`, {
        method: "POST",
      });
      held.hold({ ...item, read_at: null });
      updateBothCaches(item.id, (row) => ({ ...row, read_at: null }));
      // The unread list is its own server page; refetch so the item reappears there.
      void unread.load();
      emitNotificationChange();
      void haptic("selection");
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("alertsCouldNotUpdate")), () => {
        void markUnread(item);
      });
    } finally {
      setReadingId(null);
    }
  }

  function toggleRead(item: InboxItem) {
    if (item.read_at) void markUnread(item);
    else void markRead(item);
  }

  /** Dismissed first: the sheet would stay over the page it opens. */
  function open(item: InboxItem, href: Parameters<typeof openNotification>[0]) {
    if (!item.read_at) void markRead(item);
    router.dismiss();
    openNotification(href);
  }

  function toggleExpanded(item: InboxItem) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
    if (!item.read_at) void markRead(item);
  }

  function confirmDelete(item: InboxItem) {
    alert(t("notificationsDeleteTitle"), t("notificationsDeleteBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("delete"),
        style: "destructive",
        onPress: () => void deleteNotification(item),
      },
    ]);
  }

  async function deleteNotification(item: InboxItem) {
    setDeletingId(item.id);
    try {
      await apiFetch<{ id: number }>(`/api/me/notifications/${item.id}`, {
        method: "DELETE",
      });
      removeFromBothCaches(item.id);
      held.release(item.id);
      setExpanded((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
      emitNotificationChange();
      void haptic("warning");
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("notificationsCouldNotDelete")), () => {
        void deleteNotification(item);
      });
    } finally {
      setDeletingId(null);
    }
  }

  const refreshControl = usePullRefresh(() => Promise.all([all.load(), unread.load()]));

  const items = held.items;

  return (
    <ScrollGestureBoundary
      enabled={notificationScrollGuardEnabled}
      gesture={notificationScrollGesture}
    >
      <ScrollView
        ref={scrollRef}
        testID="notification-list"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          ...readable.content,
          // The rows carry the margin, so a swipe uncovers its action up to the edge.
          paddingHorizontal: 0,
          paddingBottom: Math.max(32, bottomInset + 16),
          // Liquid Glass insets under its bar itself; older iOS's transparent bar covers the content.
          paddingTop: headerInset + space.xs,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        {...end}
      >
        <View style={{ gap: space.lg, paddingHorizontal: readable.gutter }}>
          <StaleDataBanner updatedAt={staleSince} />
          {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
          {loading && !data ? (
            <SkeletonGroup>
              <SkeletonRows />
            </SkeletonGroup>
          ) : null}
        </View>

        {!loading && !error && items.length === 0 ? (
          <EmptyState
            icon="tray"
            art="inbox"
            title={unreadOnly ? t("notificationsNoUnread") : t("notificationsEmptyTitle")}
          />
        ) : null}

        {items.map((item) => {
          const href = notificationHref(item, me?.capabilities ?? []);
          return (
            <NotificationRow
              key={item.id}
              item={item}
              expanded={href ? undefined : expanded.has(item.id)}
              gutter={readable.gutter}
              onPress={() => (href ? open(item, href) : toggleExpanded(item))}
              busy={readingId === item.id || deletingId === item.id}
              onDelete={() => confirmDelete(item)}
              onToggleRead={() => toggleRead(item)}
              scrollGesture={notificationScrollGuardEnabled ? notificationScrollGesture : undefined}
            />
          );
        })}

        <ListFooter
          loading={list.loadingMore}
          error={list.moreError}
          onRetry={() => void list.loadMore()}
        />
      </ScrollView>
    </ScrollGestureBoundary>
  );
});
