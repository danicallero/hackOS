import type {
  LiveActivityConfigKind,
  MyLiveActivityPreferences,
} from "@hackos/shared/live-activities";
import { useState } from "react";
import { ScrollView, Text, useWindowDimensions } from "react-native";
import { AppRefreshControl } from "@/components/app-refresh-control";
import {
  ActionButton,
  AppSwitch,
  EmptyState,
  Section,
  SWITCH_IN_ROW_STYLE,
} from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import {
  SORTABLE_HANDLE_WIDTH,
  SortableList,
  SortableScrollLock,
} from "@/components/sortable-list";
import { useLocale } from "@/lib/i18n";
import { useLiveActivityKinds } from "@/lib/live-activities/use-live-activity-kinds";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { colors, type } from "@/theme";

type KindPreference = MyLiveActivityPreferences["kinds"][number];

export const LIVE_ACTIVITY_KIND_LABEL = {
  activity: "liveActivityKindActivity",
  attendee_activity: "liveActivityKindAttendeeActivity",
  queue: "liveActivityKindQueue",
  deadline: "liveActivityKindDeadline",
  accreditation: "liveActivityKindAccreditation",
} as const satisfies Record<LiveActivityConfigKind, string>;

function useRowHeight() {
  const { fontScale } = useWindowDimensions();
  return Math.round(50 * Math.max(1, fontScale));
}

/**
 * #966 (H38, H25, H59, H19, H22): Notifications → Live Activities. The kinds
 * this account receives, each with its switch, in the person's own priority
 * order: drag a row's handle (or use the VoiceOver move actions) to decide
 * which kinds take the device's few slots first.
 */
export function LiveActivityKindsScreen() {
  const { t } = useLocale();
  const kinds = useLiveActivityKinds(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();

  async function onRefresh() {
    setRefreshing(true);
    try {
      await kinds.load();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <SortableScrollLock.Provider value={setDragging}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          gap: 20,
          padding: 16,
          paddingBottom: Math.max(32, tabBarBottomInset + 16),
        }}
        scrollEnabled={!dragging}
        refreshControl={
          <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
        }
      >
        {kinds.loading && !kinds.ready ? <RequestFeedback loading /> : null}
        {kinds.error ? (
          <RequestFeedback
            error={kinds.error}
            onRetry={() => void kinds.load()}
            retrying={kinds.loading}
          />
        ) : null}
        {kinds.actionError ? (
          <RequestFeedback
            error={kinds.actionError}
            onRetry={kinds.retry}
            retrying={kinds.ordering || kinds.busyKind !== null}
          />
        ) : null}
        {kinds.ready && !kinds.error && kinds.kinds.length === 0 ? (
          <EmptyState icon="bell" title={t("scannerNoResults")} />
        ) : null}
        {kinds.kinds.length > 0 ? (
          <Section footer={kinds.kinds.length > 1 ? t("liveActivityOrderFooter") : undefined}>
            <KindOrderList
              kinds={kinds.kinds}
              busyKind={kinds.busyKind}
              onToggle={(kind, enabled) => void kinds.toggle(kind, enabled)}
              onReorder={(order) => void kinds.reorder(order)}
            />
          </Section>
        ) : null}
        {kinds.customOrder ? (
          <Section>
            <ActionButton
              label={t("liveActivityResetOrder")}
              busy={kinds.ordering}
              onPress={() => void kinds.resetOrder()}
            />
          </Section>
        ) : null}
      </ScrollView>
    </SortableScrollLock.Provider>
  );
}

export function KindOrderList({
  kinds,
  busyKind,
  onToggle,
  onReorder,
}: {
  kinds: KindPreference[];
  busyKind: LiveActivityConfigKind | null;
  onToggle: (kind: LiveActivityConfigKind, enabled: boolean) => void;
  onReorder: (order: LiveActivityConfigKind[]) => void;
}) {
  const { t } = useLocale();
  const height = useRowHeight();
  const order = kinds.map((item) => item.kind);
  return (
    <SortableList
      keys={order}
      height={height}
      onReorder={onReorder}
      separatorInset={SORTABLE_HANDLE_WIDTH}
      rowStyle={{ paddingRight: 16 }}
      handleText={(kind, index) => ({
        label: t("liveActivityReorder", { kind: t(LIVE_ACTIVITY_KIND_LABEL[kind]) }),
        position: t("liveActivityOrderPosition", {
          position: String(index + 1),
          total: String(order.length),
        }),
        moveUp: t("liveActivityMoveUp"),
        moveDown: t("liveActivityMoveDown"),
      })}
      renderRow={(kind) => {
        const label = t(LIVE_ACTIVITY_KIND_LABEL[kind]);
        return (
          <>
            <Text
              numberOfLines={2}
              style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize }}
            >
              {label}
            </Text>
            <AppSwitch
              accessibilityLabel={label}
              disabled={busyKind === kind}
              onValueChange={(next) => onToggle(kind, next)}
              style={[SWITCH_IN_ROW_STYLE, { marginLeft: 12 }]}
              value={kinds.find((item) => item.kind === kind)?.enabled ?? false}
            />
          </>
        );
      }}
    />
  );
}
