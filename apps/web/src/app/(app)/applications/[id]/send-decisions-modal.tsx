"use client";

// Batch send decisions (H14).

import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useState } from "react";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export function SendDecisionsModal({
  id,
  wave: defaultWave,
  waves,
  open,
  onOpenChange,
  onSent,
}: {
  id: number;
  wave: number;
  waves: number[];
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
      title={t("sendDecisionWave", { wave })}
      description={t("sendDecisionWaveDescription", { wave })}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
            {t("cancel")}
          </Button>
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
        {waves.length > 1 && (
          <Select value={String(wave)} onValueChange={(value) => setChosenWave(Number(value))}>
            <SelectTrigger aria-label={t("decisionWaves")} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {waves.map((number) => (
                <SelectItem key={number} value={String(number)}>
                  {t("decisionWave", { wave: number })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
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
