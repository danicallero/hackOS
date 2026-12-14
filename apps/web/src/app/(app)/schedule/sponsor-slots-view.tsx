"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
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
import { SponsorOwnSlot, SponsorUnplacedActivity } from "./sponsor-own-slot";
import { SponsorSlotTimeline } from "./sponsor-slot-timeline";

type Confirmation =
  | { kind: "release"; slot: SponsorSlot }
  | { kind: "delete"; activity: SponsorActivity };

/** `slotId` places a new activity in that slot once saved. */
type Editing = { activity: SponsorActivity } | { activity: null; slot?: SponsorSlot };

/** H68: the representative's page on /schedule. */
export function SponsorSlotsView() {
  const { t } = useLocale();
  return (
    <PageLayout>
      <PageHeader title={t("sponsorSlotsTitle")} />
      <SponsorScheduleTab />
    </PageLayout>
  );
}

/**
 * H68/H69: a company's slots and its activities, not the event programme.
 * Content only, so whatever hosts it supplies the page and the heading.
 */
export function SponsorScheduleTab() {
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
  const unplaced = data?.activities.filter((activity) => activity.scheduleId === null) ?? [];
  const canClaim = data !== undefined && data !== null && own.length < data.claimLimit;

  return (
    <>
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
      ) : (
        <div className="space-y-10">
          <SectionCard
            variant="plain"
            title={t("sponsorYourSlots")}
            state={
              data.slots.length > 0 && (
                <span className="type-meta text-muted-foreground tabular-nums">
                  {t("slotsClaimedCount", { held: own.length, limit: data.claimLimit })}
                </span>
              )
            }
            action={
              <Button variant="outline" size="sm" onClick={() => setEditing({ activity: null })}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t("sponsorNewActivity")}
              </Button>
            }
          >
            {own.length === 0 && unplaced.length === 0 ? (
              <EmptyState inline title={t("sponsorNoneClaimed")} />
            ) : (
              <ul className="divide-y divide-border/60">
                {own.map((slot) => (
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
                ))}
                {unplaced.map((activity) => (
                  <SponsorUnplacedActivity
                    key={activity.id}
                    activity={activity}
                    onEdit={() => setEditing({ activity })}
                    onDelete={() => setConfirmation({ kind: "delete", activity })}
                  />
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard variant="plain" title={t("sponsorAgenda")}>
            {data.slots.length === 0 ? (
              <EmptyState inline title={t("sponsorNoSlots")} />
            ) : (
              <SponsorSlotTimeline
                slots={data.slots}
                references={data.references}
                enterpriseId={data.enterpriseId}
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
    </>
  );
}
