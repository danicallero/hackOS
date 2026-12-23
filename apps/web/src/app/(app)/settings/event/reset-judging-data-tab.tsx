"use client";

import { useId, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { PageSection } from "@/components/common/page-section";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const SERVER_CONFIRMATION_PHRASE = "WIPE_Q_DATA";

/** H16-H40, H53 */
export function ResetJudgingDataTab() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [pending, setPending] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const phraseId = useId();
  const [phraseError, setPhraseError] = useState(false);
  const phraseLabel = t("resetJudgingDataPhrase");

  function openReview() {
    setPhrase("");
    setPhraseError(false);
    setResetComplete(false);
    setOpen(true);
  }

  async function wipeJudgingData() {
    if (phrase.trim() !== phraseLabel) {
      setPhraseError(true);
      document.getElementById(phraseId)?.focus();
      return;
    }
    setPending(true);
    try {
      await api.post<{ ok: true }>("/api/queue/admin/reset", {
        confirmationPhrase: SERVER_CONFIRMATION_PHRASE,
        acknowledgeIrreversible: true,
      });
      setPending(false);
      setOpen(false);
      setResetComplete(true);
      toast.success(t("judgingDataReset"), { compactTitle: t("toastResetJudging") });
    } catch (err) {
      setPending(false);
      toast.error(apiErrorText(err, t, t("couldNotResetJudgingData")), t("toastResetJudging"));
    }
  }

  return (
    <>
      <PageSection prominent title={t("resetJudgingDataTitle")}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground text-pretty">
            {t("resetJudgingDataDescription")}
          </p>
          <Alert variant="destructive" role="none" title={t("resetJudgingDataWarning")}>
            {t("resetJudgingDataUseOnlyWhenNeeded")}
          </Alert>
          {resetComplete && (
            <p role="status" className="text-success text-sm">
              {t("judgingDataReset")}
            </p>
          )}
          <Button type="button" variant="outline" onClick={openReview}>
            {t("wipeJudgingData")}
          </Button>
        </div>
      </PageSection>

      <AlertModal
        open={open}
        onOpenChange={setOpen}
        title={t("resetJudgingDataFinalTitle")}
        description={t("resetJudgingDataFinalDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("wipeJudgingData")}
        pending={pending}
        destructive
        onConfirm={() => void wipeJudgingData()}
      >
        <div className="space-y-2">
          <Label htmlFor={phraseId} required>
            {t("resetJudgingDataPhraseLabel", { phrase: phraseLabel })}
          </Label>
          <Input
            id={phraseId}
            aria-required
            value={phrase}
            aria-invalid={phraseError}
            aria-describedby={phraseError ? `${phraseId}-error` : undefined}
            onChange={(event) => {
              setPhrase(event.target.value);
              setPhraseError(false);
            }}
            autoComplete="off"
            spellCheck={false}
          />
          {phraseError && (
            <FieldError id={`${phraseId}-error`}>{t("resetJudgingDataPhraseError")}</FieldError>
          )}
        </div>
      </AlertModal>
    </>
  );
}
