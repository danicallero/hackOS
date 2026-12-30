"use client";

import { resolveScheduleText } from "@hackos/shared/localized-text";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { HeaderActions } from "@/components/common/header-actions";
import { MoreMenu } from "@/components/common/more-menu";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  type SponsorActivity,
  type SponsorSlot,
  sponsorSlotsApi,
  type TalkCompany,
} from "@/lib/sponsor-slots";
import { hoursToGive, type SponsorTalk } from "@/lib/sponsor-talks";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { SponsorTalkPanel } from "./sponsor-talk-panel";
import { SponsorTalks } from "./sponsor-talks";

type Open =
  | { kind: "talk"; companyId: number | null; talk: SponsorTalk; forHour: boolean }
  | { kind: "cancel"; companyId: number; slot: SponsorSlot }
  | { kind: "delete"; companyId: number; activity: SponsorActivity };

const BLANK: SponsorTalk = { slot: null, activity: null };

/** H68, H69: the same editor for a representative and for the organisation. */
export function useTalkEditor({
  companies,
  slots,
  activitiesOf,
  cancelConsequence,
  refetch,
  onBooked,
}: {
  /** The companies whose talks the viewer may write. */
  companies: TalkCompany[];
  slots: SponsorSlot[];
  activitiesOf: (companyId: number) => SponsorActivity[];
  cancelConsequence: string;
  refetch: () => void;
  onBooked?: () => void;
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const panel = useOverlayPresence(open?.kind === "talk" ? open : null);
  const cancel = useOverlayPresence(open?.kind === "cancel" ? open : null);
  const removal = useOverlayPresence(open?.kind === "delete" ? open : null);

  const canBook = (company: TalkCompany) => company.claimsLeft !== 0;
  /** Whoever assigns hours can add one along with the talk. */
  const canAdd = (company: TalkCompany) => company.talksLeft > 0 || company.claimsLeft === null;
  const addable = companies.filter(canAdd);
  const draftsOf = (companyId: number) =>
    activitiesOf(companyId).filter((activity) => activity.scheduleId === null);

  function done(booked: boolean) {
    setOpen(null);
    refetch();
    if (!booked) return;
    toast.success(t("sponsorBooked"), { compactTitle: t("sponsorBookTitle") });
    onBooked?.();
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

  function create() {
    const only = addable.length === 1 ? (addable[0] as TalkCompany) : null;
    setOpen({ kind: "talk", companyId: only?.id ?? null, talk: BLANK, forHour: false });
  }

  function edit(companyId: number, talk: SponsorTalk) {
    setOpen({ kind: "talk", companyId, talk, forHour: false });
  }

  /** With several drafts, the panel's first field says which one goes in the hour. */
  function fillHour(companyId: number, slot: SponsorSlot) {
    const activity = draftsOf(companyId)[0] ?? null;
    setOpen({ kind: "talk", companyId, talk: { slot, activity }, forHour: true });
  }

  const createButton = (variant?: "outline") => (
    <Button variant={variant} onClick={create}>
      <PlusIcon aria-hidden="true" />
      {t("sponsorTalkNew")}
    </Button>
  );

  function rowActions(company: TalkCompany, talk: SponsorTalk) {
    const { slot, activity } = talk;
    const title = activity
      ? resolveScheduleText(activity, language).title
      : t("sponsorTalkMissing");
    const movable = hoursToGive(slots, company.id, slot !== null || canBook(company)).length > 0;
    return (
      <>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (slot && !activity) fillHour(company.id, slot);
            else edit(company.id, talk);
          }}
        >
          {t(
            !activity
              ? "sponsorTalkWrite"
              : !movable
                ? "sponsorTalkEditTitle"
                : slot
                  ? "sponsorTalkEdit"
                  : "sponsorTalkEditPlace",
          )}
        </Button>
        <MoreMenu label={t("rowActionsAria", { name: title })} disabled={busy}>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              if (slot) setOpen({ kind: "cancel", companyId: company.id, slot });
              else if (activity) setOpen({ kind: "delete", companyId: company.id, activity });
            }}
          >
            {slot ? <XCircleIcon aria-hidden="true" /> : <TrashIcon aria-hidden="true" />}
            {t(slot ? "sponsorCancelBooking" : "deleteTalk")}
          </DropdownMenuItem>
        </MoreMenu>
      </>
    );
  }

  const talks = (list: SponsorTalk[]) =>
    list.length === 0 ? (
      <EmptyState
        art="schedule"
        title={t("sponsorNoTalks")}
        action={addable.length > 0 ? createButton("outline") : undefined}
      />
    ) : (
      <>
        {addable.length > 0 && <HeaderActions>{createButton()}</HeaderActions>}
        <SponsorTalks
          talks={list}
          actions={(talk) => {
            const company = talk.company
              ? companies.find(({ id }) => id === talk.company?.id)
              : companies[0];
            return company && rowActions(company, talk);
          }}
        />
      </>
    );

  function talkPanel(shown: Extract<Open, { kind: "talk" }>) {
    const { talk, forHour } = shown;
    const { slot, activity } = talk;
    const company = companies.find(({ id }) => id === shown.companyId) ?? null;
    const booked = slot !== null && slot.claimedBy?.id === shown.companyId;
    const hours = !company
      ? []
      : booked && forHour
        ? [slot]
        : slots.filter(
            (option) =>
              option.id === (booked ? slot.id : undefined) ||
              hoursToGive([option], company.id, booked || canBook(company)).length > 0,
          );
    return (
      <SponsorTalkPanel
        key={`${panel.key}-${activity?.id ?? "new"}`}
        open={panel.open}
        talk={talk}
        forHour={forHour}
        booked={booked}
        hours={hours}
        drafts={company ? draftsOf(company.id) : []}
        company={company}
        canAdd={company !== null && canAdd(company)}
        companies={!slot && !activity && addable.length > 1 ? addable : []}
        onCompany={(companyId) => setOpen({ ...shown, companyId })}
        onTalk={(next) => setOpen({ ...shown, talk: { ...talk, activity: next } })}
        onClose={() => setOpen(null)}
        onBookOnly={async (hour) => {
          if (!company) return;
          await sponsorSlotsApi.claim(company.id, hour.id).catch(refreshAndThrow);
          done(true);
        }}
        onSave={async (input, titleLanguage) => {
          if (!company) return;
          await (activity
            ? sponsorSlotsApi.updateActivity(company.id, activity.id, input)
            : sponsorSlotsApi.createActivity(company.id, { ...input, titleLanguage })
          ).catch(refreshAndThrow);
          done(!booked && input.scheduleId !== undefined);
        }}
      />
    );
  }

  const overlays = (
    <>
      {panel.value && talkPanel(panel.value)}
      {cancel.value && (
        <AlertModal
          key={`cancel-${cancel.key}`}
          open={cancel.open}
          onOpenChange={(next) => !next && !busy && setOpen(null)}
          title={t("sponsorCancelTitle")}
          description={cancelConsequence}
          cancelLabel={t("sponsorKeepBooking")}
          confirmLabel={t("sponsorCancelBooking")}
          destructive
          pending={busy}
          onConfirm={() => {
            const { companyId, slot } = cancel.value as Extract<Open, { kind: "cancel" }>;
            void confirm(
              () => sponsorSlotsApi.release(companyId, slot.id),
              t("couldNotCancelBooking"),
              t("sponsorCancelBooking"),
            );
          }}
        />
      )}
      {removal.value && (
        <AlertModal
          key={`delete-${removal.key}`}
          open={removal.open}
          onOpenChange={(next) => !next && !busy && setOpen(null)}
          title={t("sponsorDeleteTalkTitle", {
            title: resolveScheduleText(removal.value.activity, language).title,
          })}
          description={t("sponsorDeleteTalkDesc")}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteTalk")}
          destructive
          pending={busy}
          onConfirm={() => {
            const { companyId, activity } = removal.value as Extract<Open, { kind: "delete" }>;
            void confirm(
              () => sponsorSlotsApi.deleteActivity(companyId, activity.id),
              t("couldNotDeleteTalk"),
              t("deleteTalk"),
            );
          }}
        />
      )}
    </>
  );

  return { talks, overlays, edit, fillHour, busy };
}
