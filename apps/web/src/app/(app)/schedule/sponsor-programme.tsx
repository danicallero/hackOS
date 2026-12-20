"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import Link from "next/link";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { type SponsorProgrammeData, type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { useScheduleInstructions } from "./schedule-instructions";
import {
  ConfirmSlotTakeaway,
  SlotAssignment,
  useSlotAssignment,
} from "./schedule-sponsorship-section";
import { type HourLook, hourRange, SponsorHours } from "./sponsor-hours";
import { type SponsorTalk, SponsorTalks } from "./sponsor-talks";

/** Booked hours in time order, then the talks still without one. */
export function programmeTalks({ slots, activities }: SponsorProgrammeData): SponsorTalk[] {
  return [
    ...slots.flatMap((slot) =>
      slot.claimedBy
        ? [
            {
              company: slot.claimedBy.name,
              slot,
              activity: activities.find((activity) => activity.scheduleId === slot.id) ?? null,
            },
          ]
        : [],
    ),
    ...activities
      .filter((activity) => activity.scheduleId === null)
      .map((activity) => ({ company: activity.enterprise.name, slot: null, activity })),
  ];
}

/** H68/H69: every company's hours and talks; whoever manages the schedule assigns from here. */
export function SponsorProgramme() {
  const { t, language } = useLocale();
  const { can, canAny } = useSessionContext();
  const canAssign = can(CAPABILITIES.SCHEDULE_MANAGE);
  const { data, error, refetch } = useLiveQuery(
    (signal) => sponsorSlotsApi.programme(signal),
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["sponsor-slots", "all"] },
  );
  const [assigning, setAssigning] = useState<SponsorSlot | null>(null);
  const { open: assignOpen, value: assigned, key: assignKey } = useOverlayPresence(assigning);
  const canInstruct = can(CAPABILITIES.SPONSORS_MANAGE);
  const instructions = useScheduleInstructions(canInstruct);

  const header = (
    <PageHeader
      title={t("sponsorScheduleTab")}
      secondaryActions={
        <>
          {instructions.settings && (
            <SponsorPageSettings
              page="schedule"
              settings={instructions.settings}
              canManage={canInstruct}
              onChange={instructions.refetch}
            />
          )}
          {canAny(CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE) && (
            <Button asChild variant="outline">
              <Link href="/schedule">{t("manageSchedule")}</Link>
            </Button>
          )}
        </>
      }
    />
  );

  if (!data) {
    const transient = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
    return (
      <>
        {header}
        {error ? (
          <ContextualError
            message={apiErrorText(error, t, t("couldNotLoadSchedule"))}
            onRetry={transient ? () => refetch() : undefined}
          />
        ) : (
          <div className="max-w-3xl space-y-4">
            <Skeleton className="h-8 w-72" />
            <Skeleton className="h-64 w-full" />
          </div>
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
      <div className="max-w-3xl space-y-10">
        {instructions.notice}
        {data.slots.length === 0 ? (
          <EmptyState title={t("sponsorNoHours")} />
        ) : (
          <SponsorHours
            slots={data.slots}
            references={data.references}
            busy={false}
            look={hourLook}
          />
        )}
        {talks.length > 0 && (
          <SectionCard variant="plain" title={t("sponsorScheduleTab")}>
            <SponsorTalks talks={talks} />
          </SectionCard>
        )}
      </div>
      {assigned && (
        <AssignSlotModal
          key={assignKey}
          open={assignOpen}
          slot={assigned}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            refetch();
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
  const [confirming, setConfirming] = useState(false);
  const { open: confirmOpen, value: confirmed, key: confirmKey } = useOverlayPresence(confirming);
  const [saving, setSaving] = useState(false);

  async function save() {
    setConfirming(false);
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
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("toastAssignSlot")}
      description={[when, slot.location].filter(Boolean).join(", ")}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            loading={saving}
            disabled={!assignment.dirty}
            onClick={() => (assignment.takesSlotAway ? setConfirming(true) : void save())}
          >
            {t("save")}
          </Button>
        </>
      }
    >
      <SlotAssignment assignment={assignment} />
      {confirmed && (
        <ConfirmSlotTakeaway
          key={confirmKey}
          open={confirmOpen}
          assignment={assignment}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void save()}
        />
      )}
    </Modal>
  );
}
