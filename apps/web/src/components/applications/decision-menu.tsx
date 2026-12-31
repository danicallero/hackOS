"use client";

import { applicationDecisions } from "@hackos/shared/application-workflow";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useRef, useState } from "react";
import {
  type DecisionChoice,
  DecisionChoiceItems,
  type DecisionWaves,
  ReturnToDraftItems,
} from "@/components/applications/decision-choices";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import type { ResponseRow } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";

export interface RunOptions {
  refresh?: boolean;
  nextStatus?: ResponseRow["status"];
  /** H14 */
  nextReturnOnSend?: boolean;
  notify?: () => void;
}

type RunAction = (
  label: string,
  fn: () => Promise<unknown>,
  options?: RunOptions,
) => Promise<unknown>;

export function DecisionMenu({
  status,
  returnOnSend,
  busy,
  run,
  responseId,
  canOverride,
  onRequestRevoke,
  onRequestReaccept,
  onRequestDecline,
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
  onRequestReaccept: () => void;
  onRequestDecline: () => void;
  onAccepted: () => void;
  waves?: DecisionWaves;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  // Opened after the menu closes, so its focus return cannot steal focus from the confirmation.
  const confirmationRequest = useRef<(() => void) | null>(null);
  const decisions = applicationDecisions(status, { override: canOverride });
  const can = (decision: (typeof decisions)[number]) => decisions.includes(decision);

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

  function returnToDraft(allowLate: boolean, autoAccept: boolean) {
    void run(
      t("returnedToDraft"),
      () =>
        api.post(`/api/responses/${responseId}/return-to-draft`, {
          allow_resubmit_after_close: allowLate,
          auto_accept_on_resubmit: autoAccept,
        }),
      { refresh: false, nextStatus: "draft" },
    );
  }

  const items = (
    <>
      {decisions.length === 0 && (
        <DropdownMenuItem disabled>{t("noDecisionActions")}</DropdownMenuItem>
      )}
      <DecisionChoiceItems
        choices={[
          ...(can("accept") ? (["accepted", "rejected", "rejected_resubmit"] as const) : []),
          ...(can("waitlist") ? (["waitlist"] as const) : []),
        ]}
        waves={waves}
        disabled={busy}
        onChoose={choose}
        onClose={() => setOpen(false)}
      />
      {can("send") && (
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
          {t("sendDecision")}
        </DropdownMenuItem>
      )}
      {can("review") && (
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
      {can("toggleResubmit") && (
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
      {can("returnToDraft") && (
        <>
          <DropdownMenuSeparator />
          <ReturnToDraftItems
            disabled={busy}
            onChoose={returnToDraft}
            onClose={() => setOpen(false)}
          />
        </>
      )}
      {can("resend") && (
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
          {t("resendDecision")}
        </DropdownMenuItem>
      )}
      {can("reaccept") && (
        <DropdownMenuItem
          disabled={busy}
          onSelect={() => {
            confirmationRequest.current = onRequestReaccept;
          }}
        >
          {t("reaccept")}
        </DropdownMenuItem>
      )}
      {can("confirmOverride") && (
        <DropdownMenuItem
          disabled={busy}
          onSelect={() =>
            void run(t("spotConfirmed"), () => api.post(`/api/responses/${responseId}/confirm`), {
              refresh: false,
              nextStatus: "confirmed",
            })
          }
        >
          {t("confirmOverride")}
        </DropdownMenuItem>
      )}
      {can("revoke") && <DropdownMenuSeparator />}
      {can("revoke") && (
        <DropdownMenuItem
          variant="destructive"
          disabled={busy}
          onSelect={() => {
            confirmationRequest.current = onRequestRevoke;
          }}
        >
          {t("revokeSpot")}
        </DropdownMenuItem>
      )}
      {can("declineOverride") && (
        <DropdownMenuItem
          variant="destructive"
          disabled={busy}
          onSelect={() => {
            confirmationRequest.current = onRequestDecline;
          }}
        >
          {t("declineOverride")}
        </DropdownMenuItem>
      )}
    </>
  );
  // H12/H14: submenu and chevron stay on the trailing side; Radix flips them when space is tight.
  return (
    <DropdownMenu dir="ltr" open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button type="button" disabled={busy}>
          {t("decide")}
          <CaretDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-52"
        style={{ direction: "ltr" }}
        onCloseAutoFocus={(event) => {
          const request = confirmationRequest.current;
          if (!request) return;
          confirmationRequest.current = null;
          event.preventDefault();
          request();
        }}
      >
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
