"use client";

import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { useEffect, useRef } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { companyTalks } from "@/lib/sponsor-talks";
import { useScheduleInstructions } from "./schedule-instructions";
import { type HourLook, SponsorHours } from "./sponsor-hours";
import { useTalkEditor } from "./sponsor-talk-editor";

interface Company {
  id: number;
  name: string;
}

/** H68, H69, H44: content only; the host supplies page and heading. */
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
    if (shared && data) void refetchOthers();
  }, [shared, data, refetchOthers]);

  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], () => refetch("sse"));

  const arrived = Boolean(data) && data?.enterpriseId === company.id;
  const slots = data?.slots ?? [];
  const claimsLeft = data?.claimsLeft ?? 0;
  const talksLeft = data?.talksLeft ?? 0;
  const editor = useTalkEditor({
    companies: data
      ? [{ ...company, representatives: data.representatives, claimsLeft, talksLeft }]
      : [],
    slots,
    activitiesOf: () => data?.activities ?? [],
    cancelConsequence: t("sponsorCancelConsequence"),
    refetch,
    onBooked: () => top.current?.scrollIntoView({ block: "center" }),
  });
  if (!arrived || !instructions.settled) {
    if (!error || arrived)
      return (
        <SkeletonRegion>
          <SkeletonSection>
            <SkeletonRows rows={4} meta />
          </SkeletonSection>
        </SkeletonRegion>
      );
    return (
      <LoadFailure title={t("couldNotLoadSchedule")} error={error} onRetry={() => refetch()} />
    );
  }

  const { enterpriseId } = data;
  const talks = companyTalks(data);
  const theirs = shared ? (others.data?.activities ?? []) : [];

  function hourLook(slot: SponsorSlot): HourLook {
    if (!slot.claimedBy) {
      const category = scheduleTypeLabel(slot.content?.type, t);
      if (claimsLeft === 0) return { state: "closed", name: category, note: t("slotFree") };
      return {
        state: "free",
        name: category,
        action: t("sponsorBook"),
        onPress: () => editor.fillHour(enterpriseId, slot),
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
      onPress: () => {
        const own = talks.find((talk) => talk.slot?.id === slot.id);
        if (own?.activity) editor.edit(enterpriseId, own);
        else editor.fillHour(enterpriseId, slot);
      },
    };
  }

  return (
    <div ref={top} className="space-y-(--page-section-gap)">
      {instructions.notice}
      <PageSection
        prominent
        title={t("sponsorYourTalks", { count: talks.length })}
        count={talks.length}
        action={
          talksLeft === 0 && (
            <span className="text-muted-foreground text-sm">{t("sponsorNoTalksLeft")}</span>
          )
        }
      >
        {editor.talks(talks)}
      </PageSection>

      <PageSection
        prominent
        title={t("sponsorBookSection")}
        action={
          slots.length > 0 && (
            <span className="text-muted-foreground text-sm">
              {claimsLeft > 0
                ? t("sponsorClaimsLeft", { count: claimsLeft })
                : t("sponsorNoClaimsLeft")}
            </span>
          )
        }
      >
        {slots.length === 0 ? (
          <EmptyState art="clock" title={t("sponsorNoHours")} />
        ) : (
          <SponsorHours
            slots={slots}
            references={data.references}
            busy={editor.busy}
            look={hourLook}
          />
        )}
      </PageSection>

      {shared && others.error && !others.data ? (
        <ContextualError message={apiErrorText(others.error, t, t("couldNotLoadSchedule"))} />
      ) : null}

      {editor.overlays}
    </div>
  );
}
