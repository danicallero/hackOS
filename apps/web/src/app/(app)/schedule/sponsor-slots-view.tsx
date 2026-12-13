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
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorActivity, type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import { SponsorActivityEditor } from "./sponsor-activity-editor";
import { SponsorOpenSlots } from "./sponsor-open-slots";
import { SponsorOwnSlot } from "./sponsor-own-slot";

type Confirmation =
  | { kind: "release"; slot: SponsorSlot }
  | { kind: "delete"; activity: SponsorActivity };

/** `slotId` places a new activity in that slot once saved. */
type Editing = { activity: SponsorActivity } | { activity: null; slot?: SponsorSlot };

/** H68/H69: a company's view of the schedule, its slots and its activities. */
export function SponsorSlotsView() {
  const { t, language } = useLocale();
  const { data, error, refetch } = useLiveQuery(
    () => sponsorSlotsApi.workspace(),
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["sponsor-slots"] },
  );
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [claiming, setClaiming] = useState<number | null>(null);

  async function run(action: () => Promise<unknown>, fallback: string, toastTitle: string) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(apiErrorText(err, t, fallback), toastTitle);
    } finally {
      refetch();
      setBusy(false);
      setClaiming(null);
      setConfirmation(null);
    }
  }

  function place(enterpriseId: number, slotId: number, activityId: number) {
    return run(
      () => sponsorSlotsApi.place(enterpriseId, slotId, activityId),
      t("couldNotSaveScheduleItem"),
      t("toastSaveActivity"),
    );
  }

  const transient = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
  const own = data?.slots.filter((slot) => slot.claimedBy?.id === data.enterpriseId) ?? [];
  const others = data?.slots.filter((slot) => slot.claimedBy?.id !== data.enterpriseId) ?? [];
  const unplaced = data?.activities.filter((activity) => activity.scheduleId === null) ?? [];
  const canClaim = data !== undefined && data !== null && own.length < data.claimLimit;

  return (
    <PageLayout>
      <PageHeader title={t("sponsorSlotsTitle")} />
      {error && !data ? (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadSchedule"))}
          onRetry={transient ? () => refetch() : undefined}
        />
      ) : !data ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : data.slots.length === 0 && data.activities.length === 0 ? (
        <EmptyState
          title={t("sponsorNoSlots")}
          action={
            <Button variant="outline" onClick={() => setEditing({ activity: null })}>
              <PlusIcon aria-hidden="true" className="size-4" />
              {t("sponsorNewActivity")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-10">
          {data.slots.length > 0 && (
            <SectionCard
              variant="plain"
              title={t("sponsorYourSlots")}
              state={
                <span className="type-meta text-muted-foreground tabular-nums">
                  {t("slotsClaimedCount", { held: own.length, limit: data.claimLimit })}
                </span>
              }
            >
              {own.length === 0 ? (
                <EmptyState inline title={t("sponsorNoneClaimed")} />
              ) : (
                own.map((slot) => (
                  <SponsorOwnSlot
                    key={slot.id}
                    slot={slot}
                    activity={data.activities.find((a) => a.scheduleId === slot.id)}
                    unplaced={unplaced}
                    busy={busy}
                    onPlace={(activityId) => void place(data.enterpriseId, slot.id, activityId)}
                    onNew={() => setEditing({ activity: null, slot })}
                    onEdit={(activity) => setEditing({ activity })}
                    onRelease={() => setConfirmation({ kind: "release", slot })}
                  />
                ))
              )}
            </SectionCard>
          )}

          {others.length > 0 && (
            <SectionCard
              variant="plain"
              title={t("sponsorOtherSlots")}
              description={
                !canClaim && others.some((slot) => !slot.claimedBy)
                  ? t("slotLimitReached")
                  : undefined
              }
            >
              <SponsorOpenSlots
                slots={others}
                canClaim={canClaim}
                claiming={claiming}
                onClaim={(slot) => {
                  setClaiming(slot.id);
                  void run(
                    async () => {
                      await sponsorSlotsApi.claim(data.enterpriseId, slot.id);
                      toast.success(t("slotClaimed"), { compactTitle: t("toastClaimSlot") });
                    },
                    t("couldNotClaimSlot"),
                    t("toastClaimSlot"),
                  );
                }}
              />
            </SectionCard>
          )}

          <SectionCard
            variant="plain"
            title={t("sponsorUnplacedActivities")}
            action={
              <Button variant="outline" size="sm" onClick={() => setEditing({ activity: null })}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t("sponsorNewActivity")}
              </Button>
            }
          >
            {unplaced.length > 0 && (
              <ul className="divide-y divide-border/60">
                {unplaced.map((activity) => {
                  const { title } = resolveScheduleText(activity, language);
                  return (
                    <li key={activity.id} className="flex items-center gap-1 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium wrap-anywhere">{title}</p>
                        {activity.type && (
                          <p className="text-muted-foreground text-sm">
                            {scheduleTypeLabel(activity.type, t)}
                          </p>
                        )}
                      </div>
                      <IconButton
                        label={`${t("edit")}: ${title}`}
                        variant="ghost"
                        onClick={() => setEditing({ activity })}
                      >
                        <PencilSimpleIcon className="size-4" />
                      </IconButton>
                      <IconButton
                        label={`${t("deleteAction")}: ${title}`}
                        variant="ghost"
                        onClick={() => setConfirmation({ kind: "delete", activity })}
                      >
                        <TrashIcon className="size-4" />
                      </IconButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        </div>
      )}

      {data && editing && (
        <SponsorActivityEditor
          activity={editing.activity}
          defaultType={editing.activity ? null : (editing.slot?.content?.type ?? null)}
          representatives={data.representatives}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (editing.activity) {
              await sponsorSlotsApi.updateActivity(data.enterpriseId, editing.activity.id, input);
              setEditing(null);
              refetch();
              return;
            }
            const { id } = await sponsorSlotsApi.createActivity(data.enterpriseId, input);
            setEditing(null);
            if (editing.slot) await place(data.enterpriseId, editing.slot.id, id);
            else refetch();
          }}
        />
      )}

      {data && confirmation && (
        <AlertModal
          open
          onOpenChange={(open) => {
            if (!open && !busy) setConfirmation(null);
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
