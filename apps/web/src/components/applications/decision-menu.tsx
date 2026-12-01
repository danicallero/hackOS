"use client";

// Administrative decision actions for the response open in the review modal.

import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { GavelIcon } from "@phosphor-icons/react/dist/csr/Gavel";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useState } from "react";
import {
  type DecisionChoice,
  DecisionChoiceItems,
  type DecisionWaves,
} from "@/components/applications/decision-choices";
import { IconButton } from "@/components/common/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import type { ResponseRow } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";

export interface RunOptions {
  /** A decision stays in the modal until the reviewer closes it. */
  refresh?: boolean;
  nextStatus?: ResponseRow["status"];
  /** H14: whether the (rejected_internal) response is now a reject-and-return. */
  nextReturnOnSend?: boolean;
  notify?: () => void;
}

type RunAction = (label: string, fn: () => Promise<unknown>, options?: RunOptions) => Promise<void>;

/** Admin decisions stay available without competing with the review forum. */
export function DecisionMenu({
  status,
  returnOnSend,
  busy,
  run,
  responseId,
  canOverride,
  onRequestRevoke,
  onRequestReaccept,
  onAccepted,
  waves,
}: {
  status: ResponseRow["status"];
  returnOnSend: boolean;
  busy: boolean;
  run: RunAction;
  responseId: number;
  canOverride: boolean;
  onRequestRevoke: () => void;
  /** Both send an email at once, so the caller confirms first. */
  onRequestReaccept: () => void;
  onAccepted: () => void;
  waves?: DecisionWaves;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const reviewActions =
    status === "review" || status === "waitlist" || status === "waitlist_internal";
  const canWaitlist =
    status === "review" || status === "accepted_internal" || status === "rejected_internal";
  const outboxActions =
    status === "accepted_internal" ||
    status === "rejected_internal" ||
    status === "waitlist_internal";
  const sentActions = ["accepted", "rejected", "confirmed", "declined", "expired"].includes(status);
  const hasAvailableActions = reviewActions || outboxActions || sentActions;

  function choose(choice: DecisionChoice, wave?: number) {
    const placed = wave === undefined ? {} : { wave };
    if (choice === "waitlist") {
      void run(
        t("movedToWaitlistToast"),
        () => api.post(`/api/responses/${responseId}/waitlist`, placed),
        { refresh: false, nextStatus: "waitlist_internal" },
      );
    } else if (choice === "accepted") {
      void run(
        t("acceptedUnsentToast"),
        () => api.post(`/api/responses/${responseId}/decide`, { decision: "accepted", ...placed }),
        { refresh: false, nextStatus: "accepted_internal", notify: onAccepted },
      );
    } else {
      const resubmit = choice === "rejected_resubmit";
      void run(
        t(resubmit ? "rejectedForResubmissionToast" : "rejectedUnsentToast"),
        () =>
          api.post(`/api/responses/${responseId}/decide`, {
            decision: "rejected",
            ...(resubmit ? { return_to_draft: true } : {}),
            ...placed,
          }),
        {
          refresh: false,
          nextStatus: "rejected_internal",
          ...(resubmit ? { nextReturnOnSend: true } : {}),
        },
      );
    }
  }

  const items = (
    <>
      <DropdownMenuLabel>{t("decisionLabel")}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      {!hasAvailableActions && (
        <DropdownMenuItem disabled>{t("noDecisionActions")}</DropdownMenuItem>
      )}
      <DecisionChoiceItems
        choices={[
          ...(reviewActions ? (["accepted", "rejected", "rejected_resubmit"] as const) : []),
          ...(canWaitlist ? (["waitlist"] as const) : []),
        ]}
        waves={waves}
        disabled={busy}
        onChoose={choose}
        onClose={() => setOpen(false)}
      />
      {reviewActions && (
        <>
          {status === "waitlist" && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() =>
                void run(
                  t("movedBackToReview"),
                  () =>
                    api.post(`/api/responses/${responseId}/revert-decision`, {
                      decision: "review",
                    }),
                  { refresh: false, nextStatus: "review" },
                )
              }
            >
              {t("backToReview")}
            </DropdownMenuItem>
          )}
        </>
      )}
      {outboxActions && (
        <>
          <DropdownMenuItem
            disabled={busy}
            onSelect={() =>
              void run(
                t("decisionSent"),
                () => api.post(`/api/responses/${responseId}/send-decision`),
                {
                  refresh: false,
                  nextStatus:
                    status === "accepted_internal"
                      ? "accepted"
                      : status === "waitlist_internal"
                        ? "waitlist"
                        : returnOnSend
                          ? "draft"
                          : "rejected",
                },
              )
            }
          >
            <PaperPlaneTiltIcon aria-hidden="true" />
            {t("sendDecision")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={busy}
            onSelect={() =>
              void run(
                t("movedBackToReview"),
                () =>
                  api.post(`/api/responses/${responseId}/revert-decision`, {
                    decision: "review",
                  }),
                { refresh: false, nextStatus: "review" },
              )
            }
          >
            {t("backToReview")}
          </DropdownMenuItem>
          {status === "rejected_internal" && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() =>
                void run(
                  t("rejectionUpdated"),
                  () =>
                    api.post(`/api/responses/${responseId}/revert-decision`, {
                      decision: "rejected",
                      return_to_draft: !returnOnSend,
                    }),
                  {
                    refresh: false,
                    nextStatus: "rejected_internal",
                    nextReturnOnSend: !returnOnSend,
                  },
                )
              }
            >
              {t(returnOnSend ? "disallowResubmit" : "allowResubmit")}
            </DropdownMenuItem>
          )}
        </>
      )}
      {status !== "draft" && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={busy}>
              <FileTextIcon aria-hidden="true" />
              {t("returnToDraft")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent
              align="start"
              className="w-72 max-w-[calc(100vw-2rem)]"
              style={{ direction: "ltr" }}
            >
              <DropdownMenuItem
                className="whitespace-normal leading-snug"
                onSelect={() =>
                  void run(
                    t("returnedToDraft"),
                    () =>
                      api.post(`/api/responses/${responseId}/return-to-draft`, {
                        allow_resubmit_after_close: false,
                        auto_accept_on_resubmit: false,
                      }),
                    { refresh: false, nextStatus: "draft" },
                  )
                }
              >
                {t("returnToDraftOpen")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="whitespace-normal leading-snug"
                onSelect={() =>
                  void run(
                    t("returnedToDraft"),
                    () =>
                      api.post(`/api/responses/${responseId}/return-to-draft`, {
                        allow_resubmit_after_close: true,
                        auto_accept_on_resubmit: false,
                      }),
                    { refresh: false, nextStatus: "draft" },
                  )
                }
              >
                {t("returnToDraftLate")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="whitespace-normal leading-snug"
                onSelect={() =>
                  void run(
                    t("returnedToDraft"),
                    () =>
                      api.post(`/api/responses/${responseId}/return-to-draft`, {
                        allow_resubmit_after_close: true,
                        auto_accept_on_resubmit: true,
                      }),
                    { refresh: false, nextStatus: "draft" },
                  )
                }
              >
                {t("returnToDraftAutoAccept")}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </>
      )}
      {sentActions && (
        <>
          {(status === "accepted" || status === "rejected" || status === "expired") && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() =>
                void run(
                  t("decisionResent"),
                  () => api.post(`/api/responses/${responseId}/resend-decision`),
                  { refresh: false, nextStatus: status === "expired" ? "accepted" : status },
                )
              }
            >
              {t("resend")}
            </DropdownMenuItem>
          )}
          {(status === "accepted" || status === "rejected") && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() =>
                void run(
                  t("movedBackToReview"),
                  () =>
                    api.post(`/api/responses/${responseId}/revert-decision`, {
                      decision: "review",
                    }),
                  { refresh: false, nextStatus: "review" },
                )
              }
            >
              {t("backToReview")}
            </DropdownMenuItem>
          )}
          {(status === "rejected" || status === "declined" || status === "expired") && (
            <DropdownMenuItem disabled={busy} onSelect={onRequestReaccept}>
              {t("reaccept")}
            </DropdownMenuItem>
          )}
          {(status === "accepted" || status === "confirmed") && (
            <DropdownMenuItem variant="destructive" disabled={busy} onSelect={onRequestRevoke}>
              {t("revokeSpot")}
            </DropdownMenuItem>
          )}
          {canOverride && status === "accepted" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={busy}
                onSelect={() =>
                  void run(
                    t("spotConfirmed"),
                    () => api.post(`/api/responses/${responseId}/confirm`),
                    { refresh: false, nextStatus: "confirmed" },
                  )
                }
              >
                {t("confirmOverride")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                disabled={busy}
                onSelect={() =>
                  void run(
                    t("spotDeclined"),
                    () => api.post(`/api/responses/${responseId}/decline`),
                    { refresh: false, nextStatus: "declined" },
                  )
                }
              >
                {t("declineOverride")}
              </DropdownMenuItem>
            </>
          )}
        </>
      )}
    </>
  );
  // H12/H14: keep the submenu and its chevron on the same (trailing) side of
  // the decision menu. Radix flips it automatically when the viewport is tight.
  return (
    <DropdownMenu dir="ltr" open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          disabled={busy}
          label={t("decisionMenuLabel")}
        >
          <GavelIcon aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52" style={{ direction: "ltr" }}>
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
