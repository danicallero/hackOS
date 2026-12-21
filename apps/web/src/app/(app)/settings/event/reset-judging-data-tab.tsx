"use client";

import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { useId, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { PageSection } from "@/components/common/page-section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const SERVER_CONFIRMATION_PHRASE = "WIPE_Q_DATA";

/** H16-H40/H53: the event-wide project/queue/judging recovery control. */
export function ResetJudgingDataTab() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [pending, setPending] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const phraseId = useId();
  const phraseHelpId = useId();
  const phraseLabel = t("resetJudgingDataPhrase");

  function openReview() {
    setPhrase("");
    setResetComplete(false);
    setOpen(true);
  }

  async function wipeJudgingData() {
    if (phrase.trim() !== phraseLabel) return;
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
          <Alert variant="destructive" role="none">
            <AlertDescription>
              <p className="text-destructive type-label">{t("resetJudgingDataWarning")}</p>
              <p className="text-muted-foreground text-pretty text-sm">
                {t("resetJudgingDataUseOnlyWhenNeeded")}
              </p>
            </AlertDescription>
          </Alert>
          {resetComplete && (
            <p role="status" className="text-success text-sm">
              {t("judgingDataReset")}
            </p>
          )}
          <Button type="button" variant="destructive" onClick={openReview}>
            <WarningIcon aria-hidden="true" />
            {t("reviewJudgingDataReset")}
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
        confirmDisabled={phrase.trim() !== phraseLabel}
        destructive
        reverseActions
        onConfirm={() => void wipeJudgingData()}
      >
        <div className="space-y-4">
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-pretty text-sm">
            <li>{t("resetJudgingDataDeletesProjects")}</li>
            <li>{t("resetJudgingDataDeletesQueueAndJudging")}</li>
            <li>{t("resetJudgingDataClearsChallengeMappings")}</li>
            <li>{t("resetJudgingDataPreservesEventSetup")}</li>
          </ul>
          <div className="space-y-2">
            <Label htmlFor={phraseId}>{t("resetJudgingDataPhraseLabel")}</Label>
            <Input
              id={phraseId}
              value={phrase}
              onChange={(event) => setPhrase(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={phraseHelpId}
            />
            <p id={phraseHelpId} className="text-muted-foreground text-sm">
              {t("resetJudgingDataPhraseHelp", { phrase: phraseLabel })}
            </p>
          </div>
        </div>
      </AlertModal>
    </>
  );
}
