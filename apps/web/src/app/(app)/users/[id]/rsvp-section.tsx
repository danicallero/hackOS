"use client";

// #933. The API audits edits.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { InlineSelectCell } from "@/components/common/editable-cells";
import { LoadFailure } from "@/components/common/load-failure";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useSavedToast } from "@/hooks/use-saved-toast";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { RsvpAnswer, StaffRsvpItem } from "@/lib/rsvp";
import { useCan } from "@/lib/session";
import { formatUserDate } from "./shared";
import { useActivityPasses } from "./use-activity-passes";

const GRID = "rsvp";
const ANSWERS: readonly RsvpAnswer[] = ["yes", "no", "unsure"];
const ANSWER_LABELS = {
  yes: "rsvpWillAttend",
  no: "rsvpWillNotAttend",
  unsure: "rsvpUnsure",
} as const;

const inTimeOrder = (items: readonly StaffRsvpItem[]) =>
  [...items].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

export function RsvpSection({ userId }: { userId: number }) {
  const { t, language } = useLocale();
  const canManage = useCan(CAPABILITIES.MEAL_PLANS_MANAGE);
  const savedToast = useSavedToast({ single: true });
  const {
    data: items,
    error,
    reload,
    refresh,
    mutate,
  } = useServerResource(
    ["users", userId, "rsvps"],
    async (signal) => {
      const read = await api.get<{ items: StaffRsvpItem[] }>(`/api/users/${userId}/rsvps`, {
        signal,
      });
      return read.items;
    },
    { namedByAccount: true },
  );
  const { data: activity } = useActivityPasses(userId);
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_RSVP_UPDATED, EVENTS.DOMAIN_CHANGED],
    refresh,
  );

  if (error && !items) {
    return (
      <PageSection prominent title={t("profileRsvpTitle")}>
        <LoadFailure title={t("couldNotLoadRsvps")} error={error} onRetry={reload} />
      </PageSection>
    );
  }
  // Most people are asked nothing, so a skeleton would announce a section that never comes.
  if (!items || items.length === 0) return null;

  // Only the answer that changed is sent, so the ones without an answer keep having none.
  async function save(activityId: number, answer: RsvpAnswer) {
    try {
      const saved = await api.put<{ items: StaffRsvpItem[] }>(`/api/users/${userId}/rsvps`, {
        answers: [{ activityId, answer }],
      });
      mutate(saved.items);
    } catch (err) {
      void refresh();
      throw err;
    }
  }

  // Repeated servings are several passes of one activity.
  const passed = activity && new Set(activity.passes.map((pass) => pass.activityId));
  const passStatus = (item: StaffRsvpItem) => {
    if (passed?.has(item.activityId))
      return (
        <span className="text-sm">
          {t(item.isMeal ? "rsvpMealServed" : "rsvpActivityAttended")}
        </span>
      );
    return passed && item.passDue ? <StatusBadge>{t("rsvpNoPass")}</StatusBadge> : undefined;
  };

  const answerCell = (item: StaffRsvpItem) => {
    const previous = item.answer;
    if (!canManage || item.locked)
      return (
        <span className="flex flex-wrap items-center gap-x-3">
          {previous === null ? (
            <span className="text-muted-foreground">{t("rsvpUnanswered")}</span>
          ) : (
            <span>{t(ANSWER_LABELS[previous])}</span>
          )}
          {canManage && (
            <span className="text-muted-foreground text-sm">{t("rsvpAnswerClosed")}</span>
          )}
        </span>
      );
    return (
      <InlineSelectCell
        grid={GRID}
        framed
        required
        fieldLabel={item.name}
        value={previous}
        options={[...ANSWERS]}
        labelForOption={(value) => t(ANSWER_LABELS[value as RsvpAnswer])}
        emptyLabel={t("rsvpUnanswered")}
        errorMessage={t("couldNotSaveUserRsvp")}
        errorTitle={t("toastSaveRsvps")}
        onSave={async (next) => {
          await save(item.activityId, next as RsvpAnswer);
          savedToast(
            item.name,
            previous === null ? undefined : () => save(item.activityId, previous),
          );
          return true;
        }}
      />
    );
  };

  return (
    <PageSection prominent title={t("profileRsvpTitle")}>
      <RowList>
        {inTimeOrder(items).map((item) => (
          <PageRow
            key={item.activityId}
            href={null}
            title={item.name}
            subtitle={formatUserDate(item.date, language)}
            status={passStatus(item)}
            actions={<div className="w-36 text-sm sm:w-48">{answerCell(item)}</div>}
          />
        ))}
      </RowList>
    </PageSection>
  );
}
