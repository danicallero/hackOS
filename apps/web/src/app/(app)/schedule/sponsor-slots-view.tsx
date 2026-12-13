"use client";

import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type SponsorActivity, type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import { SponsorActivityEditor } from "./sponsor-activity-editor";

type Confirmation =
  | { kind: "release"; slot: SponsorSlot }
  | { kind: "delete"; activity: SponsorActivity };

/** H68/H69: a company's view of the schedule, its slots and its activities. */
export function SponsorSlotsView() {
  const { t, language } = useLocale();
  const { data, error, refetch } = useLiveQuery(
    () => sponsorSlotsApi.workspace(),
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["sponsor-slots"] },
  );
  const [editing, setEditing] = useState<SponsorActivity | "new" | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, fallback: string, toastTitle: string) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(apiErrorText(err, t, fallback), toastTitle);
    } finally {
      setBusy(false);
      setConfirmation(null);
      refetch();
    }
  }

  const transient = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
  const when = (slot: SponsorSlot) =>
    `${formatEventDate(slot.startsAt, language, "weekdayDayMonthText")}, ${formatEventDate(slot.startsAt, language, "clock")}–${formatEventDate(slot.endsAt, language, "clock")}`;
  const held = data?.slots.filter((slot) => slot.claimedBy?.id === data.enterpriseId).length ?? 0;

  return (
    <PageLayout>
      <PageHeader title={t("sponsorSlotsTitle")} />
      {error && !data ? (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadSchedule"))}
          onRetry={transient ? () => refetch() : undefined}
        />
      ) : !data ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div className="space-y-8">
          <PageSection title={t("sponsorSlotsHeld", { held, limit: data.claimLimit })}>
            {data.slots.length === 0 ? (
              <EmptyState title={t("sponsorNoSlots")} />
            ) : (
              <RowList>
                {data.slots.map((slot) => {
                  const mine = slot.claimedBy?.id === data.enterpriseId;
                  const title =
                    mine && slot.content?.activityId
                      ? resolveScheduleText(slot.content, language).title
                      : (slot.claimedBy?.name ??
                        (slot.content
                          ? resolveScheduleText(slot.content, language).title
                          : t("slotFree")));
                  return (
                    <div key={slot.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="font-medium wrap-anywhere">{title}</p>
                        <p className="text-muted-foreground text-sm">{when(slot)}</p>
                        {slot.location && (
                          <p className="text-muted-foreground text-sm">{slot.location}</p>
                        )}
                      </div>
                      {mine ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={String(slot.content?.activityId ?? "")}
                            disabled={busy}
                            onValueChange={(id) =>
                              void run(
                                () => sponsorSlotsApi.place(data.enterpriseId, slot.id, Number(id)),
                                t("couldNotSaveScheduleItem"),
                                t("toastSaveActivity"),
                              )
                            }
                          >
                            <SelectTrigger className="w-56" aria-label={t("sponsorSlotActivity")}>
                              <SelectValue placeholder={t("sponsorSlotPending")} />
                            </SelectTrigger>
                            <SelectContent>
                              {data.activities
                                .filter((a) => a.scheduleId === null || a.scheduleId === slot.id)
                                .map((a) => (
                                  <SelectItem key={a.id} value={String(a.id)}>
                                    {resolveScheduleText(a, language).title}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setConfirmation({ kind: "release", slot })}
                          >
                            {t("slotRelease")}
                          </Button>
                        </div>
                      ) : slot.claimedBy ? null : (
                        <Button
                          size="sm"
                          disabled={busy || held >= data.claimLimit}
                          onClick={() =>
                            void run(
                              () => sponsorSlotsApi.claim(data.enterpriseId, slot.id),
                              t("couldNotClaimSlot"),
                              t("toastClaimSlot"),
                            )
                          }
                        >
                          {t("slotClaim")}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </RowList>
            )}
          </PageSection>

          <PageSection title={t("sponsorActivitiesTitle")}>
            {data.activities.length > 0 && (
              <RowList>
                {data.activities.map((activity) => {
                  const { title } = resolveScheduleText(activity, language);
                  const slot = data.slots.find((s) => s.id === activity.scheduleId);
                  return (
                    <div key={activity.id} className="flex items-center gap-2 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium wrap-anywhere">{title}</p>
                        <p className="text-muted-foreground text-sm">
                          {[
                            activity.type && scheduleTypeLabel(activity.type, t),
                            slot && when(slot),
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      </div>
                      <IconButton
                        label={`${t("edit")}: ${title}`}
                        variant="ghost"
                        onClick={() => setEditing(activity)}
                      >
                        <PencilSimpleIcon className="size-4" />
                      </IconButton>
                      {activity.scheduleId === null && (
                        <IconButton
                          label={`${t("deleteAction")}: ${title}`}
                          variant="ghost"
                          onClick={() => setConfirmation({ kind: "delete", activity })}
                        >
                          <TrashIcon className="size-4" />
                        </IconButton>
                      )}
                    </div>
                  );
                })}
              </RowList>
            )}
            <Button variant="outline" size="sm" onClick={() => setEditing("new")}>
              <PlusIcon aria-hidden="true" className="size-4" />
              {t("sponsorNewActivity")}
            </Button>
          </PageSection>
        </div>
      )}

      {data && editing && (
        <SponsorActivityEditor
          activity={editing === "new" ? null : editing}
          representatives={data.representatives}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (editing === "new") await sponsorSlotsApi.createActivity(data.enterpriseId, input);
            else await sponsorSlotsApi.updateActivity(data.enterpriseId, editing.id, input);
            setEditing(null);
            refetch();
          }}
        />
      )}

      {data && confirmation && (
        <AlertModal
          open
          onOpenChange={(open) => {
            if (!open) setConfirmation(null);
          }}
          title={
            confirmation.kind === "release"
              ? t("slotReleaseTitle")
              : t("sponsorDeleteActivityTitle")
          }
          description={
            confirmation.kind === "release"
              ? t("slotReleaseConsequence")
              : resolveScheduleText(confirmation.activity, language).title
          }
          cancelLabel={t("cancel")}
          confirmLabel={confirmation.kind === "release" ? t("slotRelease") : t("deleteAction")}
          destructive
          pending={busy}
          onConfirm={() =>
            void (confirmation.kind === "release"
              ? run(
                  () => sponsorSlotsApi.release(data.enterpriseId, confirmation.slot.id),
                  t("couldNotReleaseSlot"),
                  t("toastReleaseSlot"),
                )
              : run(
                  () => sponsorSlotsApi.deleteActivity(data.enterpriseId, confirmation.activity.id),
                  t("couldNotDeleteScheduleItem"),
                  t("toastDeleteActivity"),
                ))
          }
        />
      )}
    </PageLayout>
  );
}
