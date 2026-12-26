"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { resolveLocation, resolveScheduleText } from "@hackos/shared/localized-text";
import { useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { SponsorPageSettings } from "@/components/forms/sponsor-page-settings";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { type SponsorProgrammeData, type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import type { SponsorTalk } from "@/lib/sponsor-talks";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { useScheduleInstructions } from "./schedule-instructions";
import { SlotAssignment, takeawayLabel, useSlotAssignment } from "./schedule-sponsorship-section";
import { type HourLook, hourRange, SponsorHours } from "./sponsor-hours";
import { useTalkEditor } from "./sponsor-talk-editor";

export function programmeTalks({ slots, activities }: SponsorProgrammeData): SponsorTalk[] {
  return [
    ...slots.flatMap((slot) =>
      slot.claimedBy
        ? [
            {
              company: slot.claimedBy,
              slot,
              activity: activities.find((activity) => activity.scheduleId === slot.id) ?? null,
            },
          ]
        : [],
    ),
    ...activities
      .filter((activity) => activity.scheduleId === null)
      .map((activity) => ({ company: activity.enterprise, slot: null, activity })),
  ];
}

/** H68, H69 */
export function SponsorProgramme({ nav }: { nav: React.ReactNode }) {
  const { t, language } = useLocale();
  const { can } = useSessionContext();
  const canAssign = can(CAPABILITIES.SCHEDULE_MANAGE);
  const { data, error, refetch } = useLiveQuery(
    (signal) => sponsorSlotsApi.programme(signal),
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["sponsor-slots", "all"] },
  );
  const canEdit = can(CAPABILITIES.SPONSORS_MANAGE);
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], () => refetch("sse"));
  const editor = useTalkEditor({
    companies: data?.companies ?? [],
    slots: data?.slots ?? [],
    activitiesOf: (id) =>
      (data?.activities ?? []).filter((activity) => activity.enterprise.id === id),
    cancelConsequence: t("slotReleaseConsequence"),
    refetch,
  });
  const [assigning, setAssigning] = useState<SponsorSlot | null>(null);
  const { open: assignOpen, value: assigned, key: assignKey } = useOverlayPresence(assigning);
  const instructions = useScheduleInstructions(canEdit);

  const settings = instructions.settings && (
    <SponsorPageSettings
      page="schedule"
      settings={instructions.settings}
      canManage={canEdit}
      onChange={instructions.refetch}
    />
  );
  const header = <PageHeader title={t("schedule")} nav={nav} secondaryActions={settings} />;

  if (!data || !instructions.settled) {
    return (
      <>
        {header}
        {error && !data ? (
          <LoadFailure title={t("couldNotLoadSchedule")} error={error} onRetry={() => refetch()} />
        ) : (
          <SkeletonRegion className="max-w-3xl">
            <SkeletonSection>
              <SkeletonRows rows={4} meta />
            </SkeletonSection>
          </SkeletonRegion>
        )}
      </>
    );
  }

  function hourLook(slot: SponsorSlot): HourLook {
    const onPress = canAssign ? () => setAssigning(slot) : undefined;
    if (!slot.claimedBy)
      return {
        state: "free",
        name: t("slotFree"),
        detail: scheduleTypeLabel(slot.content?.type, t),
        add: canAssign,
        onPress,
      };
    return {
      state: "filled",
      name: slot.claimedBy.name,
      detail: slot.content?.activityId
        ? resolveScheduleText(slot.content, language).title
        : t("sponsorTalkMissing"),
      onPress,
    };
  }

  const talks = programmeTalks(data);
  return (
    <>
      {header}
      <div className="min-w-0 space-y-(--page-section-gap)">
        {instructions.notice}
        <PageSection prominent title={t("sponsorScheduleTab")} count={talks.length}>
          {editor.talks(talks)}
        </PageSection>
        <PageSection prominent title={t("sponsorBookSection")}>
          {data.slots.length === 0 ? (
            <EmptyState art="clock" title={t("sponsorNoHours")} />
          ) : (
            <SponsorHours
              slots={data.slots}
              references={data.references}
              busy={editor.busy}
              look={hourLook}
            />
          )}
        </PageSection>
      </div>
      {editor.overlays}
      {assigned && (
        <AssignSlotModal
          key={assignKey}
          open={assignOpen}
          slot={assigned}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            void refetch();
          }}
        />
      )}
    </>
  );
}

function AssignSlotModal({
  open,
  slot,
  onClose,
  onAssigned,
}: {
  open: boolean;
  slot: SponsorSlot;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const assignment = useSlotAssignment(slot.id, slot.claimedBy);
  const [saving, setSaving] = useState(false);
  const takeaway = takeawayLabel(assignment);

  async function save() {
    setSaving(true);
    try {
      await sponsorSlotsApi.assignAsStaff(slot.id, {
        enterpriseId: assignment.enterpriseId,
        activityId: assignment.activityId,
      });
      onAssigned();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAssignSlot")), t("toastAssignSlot"));
    } finally {
      setSaving(false);
    }
  }

  const when = `${formatEventDate(slot.startsAt, language, "weekdayDayMonthLong")}, ${hourRange(slot, language, zone)}`;
  return (
    <Modal
      open={open}
      pending={saving}
      onOpenChange={(open) => !open && onClose()}
      title={t("toastAssignSlot")}
      description={[when, resolveLocation(slot, language)].filter(Boolean).join(", ")}
      size="sm"
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            variant={takeaway ? "warning" : "default"}
            loading={saving}
            disabled={!assignment.dirty}
            onClick={() => void save()}
          >
            {t(takeaway ?? "saveChanges")}
          </Button>
        </>
      }
    >
      <SlotAssignment assignment={assignment} />
    </Modal>
  );
}
