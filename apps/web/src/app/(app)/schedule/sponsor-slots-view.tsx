"use client";

import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { useEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorActivity, type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { useScheduleInstructions } from "./schedule-instructions";
import { type HourLook, SponsorHours } from "./sponsor-hours";
import { SponsorTalkPanel } from "./sponsor-talk-panel";
import { companyTalks, type SponsorTalk, SponsorTalks } from "./sponsor-talks";

/** The one thing open over the page. */
type Open =
  | { kind: "talk"; talk: SponsorTalk }
  | { kind: "cancel"; slot: SponsorSlot }
  | { kind: "delete"; activity: SponsorActivity };

interface Company {
  id: number;
  name: string;
}

/**
 * H68/H69: a company books an hour and says what it gives there. Content only,
 * so whatever hosts it supplies the page and the heading. `company` is the one
 * being planned for; `siblings` are the other companies the same person
 * represents, whose hours `onCompany` switches to (H44).
 */
export function SponsorScheduleTab({
  company,
  siblings = [],
  onCompany,
}: {
  company: Company;
  siblings?: Company[];
  onCompany?: (id: number) => void;
}) {
  const { t, language } = useLocale();
  const { data, error, refetch } = useLiveQuery(
    () => sponsorSlotsApi.workspaceOf(company.id),
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["sponsor-slots", company.id] },
  );
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const talk = open?.kind === "talk" ? open.talk : null;
  const { open: talkOpen, value: shownTalk, key: talkKey } = useOverlayPresence(talk);
  const {
    open: cancelOpen,
    value: cancelling,
    key: cancelKey,
  } = useOverlayPresence(open?.kind === "cancel" ? open : null);
  const {
    open: deleteOpen,
    value: deleting,
    key: deleteKey,
  } = useOverlayPresence(open?.kind === "delete" ? open : null);
  const top = useRef<HTMLDivElement>(null);
  const instructions = useScheduleInstructions(true);
  const shared = instructions.settings?.shared === true;
  const others = useLiveQuery(
    (signal) => sponsorSlotsApi.others(company.id, signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-activities", company.id], enabled: shared },
  );
  // Staff place talks through the schedule, which only reaches the workspace's stream.
  const refetchOthers = others.refetch;
  useEffect(() => {
    if (shared && data) refetchOthers();
  }, [shared, data, refetchOthers]);

  // A switch shows the chosen company's hours only once they have arrived.
  const arrived = Boolean(data) && data?.enterpriseId === company.id;
  if (!arrived || !instructions.settled) {
    if (!error || arrived)
      return (
        <SkeletonRegion>
          <SkeletonSection>
            <SkeletonRows rows={4} meta />
          </SkeletonSection>
        </SkeletonRegion>
      );
    const transient = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadSchedule"))}
        onRetry={transient ? () => refetch() : undefined}
      />
    );
  }

  const { enterpriseId, activities, slots, claimsLeft } = data;
  const free = slots.filter((slot) => !slot.claimedBy);
  const withoutHour = activities.filter((activity) => activity.scheduleId === null);
  const talks = companyTalks(data);
  const theirs = shared ? (others.data?.activities ?? []) : [];

  function done(booked: boolean) {
    setOpen(null);
    refetch();
    if (!booked) return;
    toast.success(t("sponsorBooked"), { compactTitle: t("sponsorBookTitle") });
    top.current?.scrollIntoView({ block: "center" });
  }

  async function confirm(action: () => Promise<unknown>, fallback: string, heading: string) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(apiErrorText(err, t, fallback), heading);
    } finally {
      setBusy(false);
      done(false);
    }
  }

  /** A lost race shows the hour as taken at once, behind the panel that keeps what was typed. */
  function refreshAndThrow(err: unknown): never {
    refetch();
    throw err;
  }

  function hoursFor({ slot, activity }: SponsorTalk): SponsorSlot[] {
    if (slot?.claimedBy?.id !== enterpriseId) return claimsLeft > 0 ? free : [];
    if (!activity) return [slot];
    return slots.filter((option) => option.id === slot.id || !option.claimedBy);
  }

  function hourLook(slot: SponsorSlot): HourLook {
    if (!slot.claimedBy) {
      const category = scheduleTypeLabel(slot.content?.type, t);
      if (claimsLeft === 0) return { state: "closed", name: category, note: t("slotFree") };
      return {
        state: "free",
        name: category,
        action: t("sponsorBook"),
        onPress: () => setOpen({ kind: "talk", talk: { slot, activity: withoutHour[0] ?? null } }),
      };
    }
    const sibling = siblings.find((option) => option.id === slot.claimedBy?.id);
    if (sibling) {
      const theirTalk = theirs.find((activity) => activity.scheduleId === slot.id);
      return {
        state: "other",
        name: sibling.name,
        detail: theirTalk && resolveScheduleText(theirTalk, language).title,
        onPress: onCompany && (() => onCompany(sibling.id)),
      };
    }
    if (slot.claimedBy.id !== enterpriseId) {
      const theirTalk = theirs.find((activity) => activity.scheduleId === slot.id);
      return {
        state: "other",
        name: slot.claimedBy.name,
        note: t("slotTaken"),
        detail: theirTalk && resolveScheduleText(theirTalk, language).title,
      };
    }
    return {
      state: "filled",
      name: slot.content?.activityId
        ? resolveScheduleText(slot.content, language).title
        : t("sponsorTalkUntitled"),
      note: t("sponsorMine"),
      onPress: () =>
        setOpen({
          kind: "talk",
          talk: talks.find((own) => own.slot?.id === slot.id) ?? { slot, activity: null },
        }),
    };
  }

  const booked = shownTalk?.slot?.claimedBy?.id === enterpriseId;

  return (
    <div ref={top} className="space-y-10">
      {instructions.notice}
      {talks.length > 0 && (
        <div className="max-w-(--page-width-reading)">
          <PageSection prominent title={t("sponsorYourTalks", { count: talks.length })}>
            <SponsorTalks
              talks={talks}
              actions={(next) => {
                const { slot, activity } = next;
                return (
                  <>
                    <Button
                      variant={slot && activity ? "outline" : "default"}
                      disabled={busy}
                      onClick={() => setOpen({ kind: "talk", talk: next })}
                    >
                      {t(
                        !slot
                          ? "sponsorChooseHour"
                          : activity
                            ? "sponsorTalkEdit"
                            : "sponsorTalkWrite",
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        if (slot) setOpen({ kind: "cancel", slot });
                        else if (activity) setOpen({ kind: "delete", activity });
                      }}
                    >
                      {t(slot ? "sponsorCancelBooking" : "deleteAction")}
                    </Button>
                  </>
                );
              }}
            />
          </PageSection>
        </div>
      )}

      {slots.length === 0 ? (
        <EmptyState art="clock" title={t("sponsorNoHours")} />
      ) : (
        <PageSection
          prominent
          title={t(talks.length === 0 && claimsLeft > 0 ? "sponsorPickHour" : "sponsorAllHours")}
          action={
            <span className="text-muted-foreground text-sm">
              {claimsLeft > 0
                ? t("sponsorClaimsLeft", { count: claimsLeft })
                : t("sponsorNoClaimsLeft")}
            </span>
          }
        >
          <SponsorHours slots={slots} references={data.references} busy={busy} look={hourLook} />
        </PageSection>
      )}

      {shared && others.error && !others.data ? (
        <ContextualError message={apiErrorText(others.error, t, t("couldNotLoadSchedule"))} />
      ) : null}

      {shownTalk && (
        <SponsorTalkPanel
          key={`${talkKey}-${shownTalk.activity?.id ?? "new"}`}
          open={talkOpen}
          talk={shownTalk}
          booked={booked}
          hours={hoursFor(shownTalk)}
          withoutHour={shownTalk.slot && !booked ? withoutHour : []}
          company={company.name}
          representatives={data.representatives}
          onTalk={(activity) => setOpen({ kind: "talk", talk: { ...shownTalk, activity } })}
          onClose={() => setOpen(null)}
          onBookOnly={async (slot) => {
            await sponsorSlotsApi.claim(enterpriseId, slot.id).catch(refreshAndThrow);
            done(true);
          }}
          onSave={async (input) => {
            await (shownTalk.activity
              ? sponsorSlotsApi.updateActivity(enterpriseId, shownTalk.activity.id, input)
              : sponsorSlotsApi.createActivity(enterpriseId, input)
            ).catch(refreshAndThrow);
            done(!booked);
          }}
        />
      )}

      {cancelling && (
        <AlertModal
          key={cancelKey}
          open={cancelOpen}
          onOpenChange={(next) => !next && !busy && setOpen(null)}
          title={t("sponsorCancelTitle")}
          description={t("sponsorCancelConsequence")}
          cancelLabel={t("sponsorKeepBooking")}
          confirmLabel={t("sponsorCancelBooking")}
          destructive
          pending={busy}
          onConfirm={() =>
            void confirm(
              () => sponsorSlotsApi.release(enterpriseId, cancelling.slot.id),
              t("couldNotCancelBooking"),
              t("sponsorCancelBooking"),
            )
          }
        />
      )}
      {deleting && (
        <AlertModal
          key={deleteKey}
          open={deleteOpen}
          onOpenChange={(next) => !next && !busy && setOpen(null)}
          title={t("sponsorDeleteTalkTitle")}
          description={resolveScheduleText(deleting.activity, language).title}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteAction")}
          destructive
          pending={busy}
          onConfirm={() =>
            void confirm(
              () => sponsorSlotsApi.deleteActivity(enterpriseId, deleting.activity.id),
              t("couldNotDeleteTalk"),
              t("deleteAction"),
            )
          }
        />
      )}
    </div>
  );
}
