"use client";

import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { useEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { HeaderActions } from "@/components/common/header-actions";
import { SectionCard } from "@/components/common/section-card";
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
import { usePersistedState } from "@/hooks/use-persisted-state";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type SponsorActivity, type SponsorSlot, sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import { useScheduleInstructions } from "./schedule-instructions";
import { type HourLook, SponsorHours } from "./sponsor-hours";
import { programmeTalks } from "./sponsor-programme";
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
 * so whatever hosts it supplies the page and the heading. A person who
 * represents several companies acts for one at a time, chosen in the header (H44).
 */
export function SponsorScheduleTab({
  companies,
  companyId,
}: {
  companies: Company[];
  /** Opened from a link about this company. */
  companyId?: number;
}) {
  const { t, language } = useLocale();
  const [chosen, setChosen] = usePersistedState<number | null>("sponsor-talks:company", null);
  useEffect(() => {
    if (companyId !== undefined) setChosen(companyId);
  }, [companyId, setChosen]);
  const company =
    companies.find((option) => option.id === (companyId ?? chosen)) ?? (companies[0] as Company);
  const many = companies.length > 1;
  const { data, error, refetch } = useLiveQuery(
    () => sponsorSlotsApi.workspaceOf(company.id),
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["sponsor-slots", company.id] },
  );
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const instructions = useScheduleInstructions(true);
  const shared = instructions.settings?.shared === true;
  const others = useLiveQuery(
    (signal) => sponsorSlotsApi.others(signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-activities"], enabled: shared },
  );
  // Staff place talks through the schedule, which only reaches the workspace's stream.
  const refetchOthers = others.refetch;
  useEffect(() => {
    if (shared && data) refetchOthers();
  }, [shared, data, refetchOthers]);

  const picker = many && (
    <HeaderActions>
      <Select
        value={String(company.id)}
        onValueChange={(value) => {
          setOpen(null);
          setChosen(Number(value));
        }}
      >
        <SelectTrigger className="w-56 max-w-full" aria-label={t("colEnterprise")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {companies.map((option) => (
            <SelectItem key={option.id} value={String(option.id)}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </HeaderActions>
  );

  // A switch shows the chosen company's hours only once they have arrived.
  if (!data || data.enterpriseId !== company.id) {
    if (!error)
      return (
        <div className="max-w-3xl space-y-4">
          {picker}
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-64 w-full" />
        </div>
      );
    const transient = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
    return (
      <>
        {picker}
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadSchedule"))}
          onRetry={transient ? () => refetch() : undefined}
        />
      </>
    );
  }

  const { enterpriseId, activities, slots, claimsLeft } = data;
  const free = slots.filter((slot) => !slot.claimedBy);
  const withoutHour = activities.filter((activity) => activity.scheduleId === null);
  const talks = companyTalks(data);
  const theirs = shared ? (others.data?.activities ?? []) : [];
  const theirTalks = programmeTalks({
    ...data,
    slots: slots.filter((slot) => slot.claimedBy?.id !== enterpriseId),
    activities: theirs,
  }).filter((talk) => talk.activity);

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
      if (claimsLeft === 0) return { state: "free", name: t("slotFree") };
      return {
        state: "free",
        name: t("sponsorBook"),
        add: true,
        onPress: () => setOpen({ kind: "talk", talk: { slot, activity: withoutHour[0] ?? null } }),
      };
    }
    const sibling = companies.find(
      (option) => option.id === slot.claimedBy?.id && option.id !== enterpriseId,
    );
    if (sibling) {
      const theirTalk = theirs.find((activity) => activity.scheduleId === slot.id);
      return {
        state: "other",
        name: sibling.name,
        detail: theirTalk && resolveScheduleText(theirTalk, language).title,
        onPress: () => setChosen(sibling.id),
      };
    }
    if (slot.claimedBy.id !== enterpriseId) {
      const theirTalk = theirs.find((activity) => activity.scheduleId === slot.id);
      return {
        state: "other",
        name: `${t("slotTaken")}, ${slot.claimedBy.name}`,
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

  const talk = open?.kind === "talk" ? open.talk : null;
  const booked = talk?.slot?.claimedBy?.id === enterpriseId;

  return (
    <div ref={top} className="max-w-3xl space-y-10">
      {picker}
      {instructions.notice}
      {talks.length > 0 && (
        <SectionCard variant="plain" title={t("sponsorYourTalks", { count: talks.length })}>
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
        </SectionCard>
      )}

      {slots.length === 0 ? (
        <EmptyState title={t("sponsorNoHours")} />
      ) : (
        <SectionCard
          variant="plain"
          title={t(talks.length === 0 && claimsLeft > 0 ? "sponsorPickHour" : "sponsorAllHours")}
          state={
            <span className="text-muted-foreground text-sm">
              {claimsLeft > 0
                ? t("sponsorClaimsLeft", { count: claimsLeft })
                : t("sponsorNoClaimsLeft")}
            </span>
          }
        >
          <SponsorHours slots={slots} references={data.references} busy={busy} look={hourLook} />
        </SectionCard>
      )}

      {theirTalks.length > 0 && (
        <SectionCard variant="plain" title={t("sponsorOtherTalks")}>
          <SponsorTalks talks={theirTalks} detailed />
        </SectionCard>
      )}
      {shared && others.error && !others.data ? (
        <ContextualError message={apiErrorText(others.error, t, t("couldNotLoadSchedule"))} />
      ) : null}

      {talk && (
        <SponsorTalkPanel
          key={talk.activity?.id ?? "new"}
          talk={talk}
          booked={booked}
          company={many ? company.name : undefined}
          hours={hoursFor(talk)}
          withoutHour={talk.slot && !booked ? withoutHour : []}
          representatives={data.representatives}
          onTalk={(activity) => setOpen({ kind: "talk", talk: { ...talk, activity } })}
          onClose={() => setOpen(null)}
          onBookOnly={async (slot) => {
            await sponsorSlotsApi.claim(enterpriseId, slot.id).catch(refreshAndThrow);
            done(true);
          }}
          onSave={async (input) => {
            await (talk.activity
              ? sponsorSlotsApi.updateActivity(enterpriseId, talk.activity.id, input)
              : sponsorSlotsApi.createActivity(enterpriseId, input)
            ).catch(refreshAndThrow);
            done(!booked);
          }}
        />
      )}

      {open?.kind === "cancel" && (
        <AlertModal
          open
          onOpenChange={(next) => !next && !busy && setOpen(null)}
          title={t("sponsorCancelTitle")}
          description={t("sponsorCancelConsequence")}
          cancelLabel={t("sponsorKeepBooking")}
          confirmLabel={t("sponsorCancelBooking")}
          destructive
          pending={busy}
          onConfirm={() =>
            void confirm(
              () => sponsorSlotsApi.release(enterpriseId, open.slot.id),
              t("couldNotCancelBooking"),
              t("sponsorCancelBooking"),
            )
          }
        />
      )}
      {open?.kind === "delete" && (
        <AlertModal
          open
          onOpenChange={(next) => !next && !busy && setOpen(null)}
          title={t("sponsorDeleteTalkTitle")}
          description={resolveScheduleText(open.activity, language).title}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteAction")}
          destructive
          pending={busy}
          onConfirm={() =>
            void confirm(
              () => sponsorSlotsApi.deleteActivity(enterpriseId, open.activity.id),
              t("couldNotDeleteTalk"),
              t("deleteAction"),
            )
          }
        />
      )}
    </div>
  );
}
