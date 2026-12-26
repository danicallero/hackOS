"use client";

// H30, H37

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { useLocale } from "@/lib/i18n";
import { entryAction } from "@/lib/queue";

type Send = (
  entryId: number,
  action: "manual-call",
  body: Record<string, unknown>,
) => Promise<unknown>;

interface ManualCall {
  entryId: number;
  team: string;
  targetStatus: "called" | "in_room";
  roomId: number;
  reason: string;
}

interface Question {
  team: string;
  targetStatus: ManualCall["targetStatus"];
  people: string[];
  minutesLeft: number;
  answer: (confirmed: boolean) => void;
}

function restOf(err: unknown): Pick<Question, "people" | "minutesLeft"> | null {
  if (!(err instanceof ApiError) || apiErrorReason(err) !== ERROR_REASONS.TEAM_RESTING) return null;
  const { members, minutesLeft } = err.details as { members: string[]; minutesLeft: number };
  return { people: members, minutesLeft };
}

/**
 * Calls a team by hand, asking first when it is resting. `call` resolves to false when the person
 * leaves it resting. Render `question` where the calls are made.
 */
export function useManualCall(send: Send = entryAction) {
  const { t, language } = useLocale();
  const [asked, setAsked] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);

  async function call({ entryId, team, ...body }: ManualCall): Promise<boolean> {
    try {
      await send(entryId, "manual-call", { ...body, restConfirmed: false });
      return true;
    } catch (err) {
      const rest = restOf(err);
      if (!rest) throw err;
      const confirmed = await new Promise<boolean>((answer) => {
        setAsked({ team, targetStatus: body.targetStatus, ...rest, answer });
        setOpen(true);
      });
      if (!confirmed) return false;
      await send(entryId, "manual-call", { ...body, restConfirmed: true });
      return true;
    }
  }

  function settle(confirmed: boolean) {
    setOpen(false);
    asked?.answer(confirmed);
  }

  const question = asked && (
    <AlertModal
      open={open}
      onOpenChange={(next) => !next && settle(false)}
      title={t("teamRestingTitle", { team: asked.team })}
      description={t("teamRestingDescription", {
        people: new Intl.ListFormat(language, { type: "conjunction" }).format(
          asked.people.length > 0 ? asked.people : [asked.team],
        ),
        count: asked.minutesLeft,
      })}
      cancelLabel={t("cancel")}
      confirmLabel={t(asked.targetStatus === "in_room" ? "bringIn" : "callAnyway")}
      warning
      onConfirm={() => settle(true)}
    />
  );

  return { call, question };
}
