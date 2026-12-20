"use client";

// Batch send decisions (H14).

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useState } from "react";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export function SendDecisionsModal({
  id,
  wave: defaultWave,
  waves,
  numbered,
  open,
  onOpenChange,
  onSent,
}: {
  id: number;
  wave: number;
  waves: number[];
  numbered: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent: () => void | Promise<void>;
}) {
  const { t } = useLocale();
  const [includeAccepted, setIncludeAccepted] = useState(true);
  const [includeRejected, setIncludeRejected] = useState(false);
  const [includeWaitlisted, setIncludeWaitlisted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chosenWave, setChosenWave] = useState<number | null>(null);
  const wave = chosenWave !== null && waves.includes(chosenWave) ? chosenWave : defaultWave;

  function changeOpen(next: boolean) {
    if (!next) setChosenWave(null);
    onOpenChange(next);
  }

  async function send() {
    setBusy(true);
    try {
      // POST /api/applications/:id/send-decisions (APPLICATIONS_DECIDE) — sends
      // selected internal decisions in this wave (H14).
      const { sent, tokens } = await api.post<{
        sent: number;
        tokens: Array<{ responseId: number; token: string | null }>;
      }>(
        `/api/applications/${id}/send-decisions`,
        {
          wave,
          include_accepted: includeAccepted,
          include_rejected: includeRejected,
          include_waitlisted: includeWaitlisted,
        },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      );
      await onSent();
      const tokenCount = tokens.filter((tok) => tok.token).length;
      const msg =
        sent === 0
          ? t("nothingLeftToSend")
          : tokenCount > 0
            ? t("sentDecisionsWithLinks", { sent, tokenCount })
            : t("sentDecisions", { sent });
      toast.success(msg, { compactTitle: t("sendDecisions") });
      changeOpen(false);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSendDecisions")), t("sendDecisions"));
      // Rows before the failure were already sent; show the real state.
      await onSent();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={changeOpen}
      icon={PaperPlaneTiltIcon}
      title={numbered ? t("sendDecisionWave", { wave }) : t("sendDecisions")}
      description={
        numbered ? t("sendDecisionWaveDescription", { wave }) : t("sendDecisionsDescription")
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
            {t("cancel")}
          </Button>
          {waves.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline">
                  <span className="sr-only">{t("decisionWaves")}: </span>
                  {t("decisionWave", { wave })}
                  <CaretDownIcon aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={String(wave)}
                  onValueChange={(value) => setChosenWave(Number(value))}
                >
                  {waves.map((number) => (
                    <DropdownMenuRadioItem key={number} value={String(number)}>
                      {t("decisionWave", { wave: number })}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button
            disabled={busy || !(includeAccepted || includeRejected || includeWaitlisted)}
            onClick={send}
            loading={busy}
          >
            {t("sendNow")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {[
          ["send-accepted", "sendAcceptedLabel", includeAccepted, setIncludeAccepted],
          ["send-rejected", "sendRejectedLabel", includeRejected, setIncludeRejected],
          ["send-waitlisted", "sendWaitlistedLabel", includeWaitlisted, setIncludeWaitlisted],
        ].map(([key, label, checked, setChecked]) => (
          <div key={key as string} className="flex items-center justify-between gap-4">
            <Label htmlFor={key as string} className="text-sm">
              {t(label as MessageKey)}
            </Label>
            <Switch
              id={key as string}
              checked={checked as boolean}
              onCheckedChange={setChecked as (value: boolean) => void}
            />
          </div>
        ))}
      </div>
    </Modal>
  );
}
