"use client";

import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useState } from "react";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { TranslateButton } from "@/components/common/translation-review";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";

/** On a phone the page opens it from its menu: three actions leave no room for the title. */
export function ChallengeAlertDialog({
  challengeId,
  canTargetParticipants,
  open,
  onOpenChange: setOpen,
}: {
  challengeId: number;
  canTargetParticipants: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const [title, setTitle] = useState(EMPTY_I18N);
  const [body, setBody] = useState(EMPTY_I18N);
  const [allParticipants, setAllParticipants] = useState(false);
  const [sending, setSending] = useState(false);
  const [checked, setChecked] = useState(false);
  const titleMissing = Object.values(title).some((value) => !value.trim());
  const bodyMissing = Object.values(body).some((value) => !value.trim());

  async function send(event: React.FormEvent) {
    event.preventDefault();
    // The panel is portaled out of the challenge editor's form, but React still bubbles submit to it.
    event.stopPropagation();
    if (sending) return;
    setChecked(true);
    if (titleMissing || bodyMissing) {
      document.getElementById(titleMissing ? "alert-title" : "alert-body")?.focus();
      return;
    }
    setSending(true);
    try {
      const result = await api.post<{ recipients: number }>(
        `/api/challenges/${challengeId}/alerts`,
        {
          title,
          body,
          target: allParticipants ? "participants" : "challenge",
        },
      );
      toast.success(t("challengeAlertSent", { count: result.recipients }), {
        compactTitle: t("sendChallengeAlert"),
      });
      setOpen(false);
      setChecked(false);
      setTitle(EMPTY_I18N);
      setBody(EMPTY_I18N);
    } catch (error) {
      toast.error(apiErrorText(error, t, t("couldNotSendChallengeAlert")), t("sendChallengeAlert"));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="max-md:hidden"
        onClick={() => setOpen(true)}
      >
        <MegaphoneIcon aria-hidden="true" className="size-4" />
        {t("sendChallengeAlert")}
      </Button>
      <SidePanelEditor
        icon={PaperPlaneTiltIcon}
        open={open}
        pending={sending}
        onOpenChange={setOpen}
        title={t("sendChallengeAlert")}
        description={t("challengeAlertRecipients")}
        footer={
          <>
            <TranslateButton
              texts={reviewTextsOf({ title, body }, t)}
              onApply={(approved) => {
                const next = applyReviewedTexts({ title, body }, approved);
                setTitle(next.title);
                setBody(next.body);
              }}
              disabled={sending}
            />
            <SubmitButton form="challenge-alert-form" pending={sending}>
              {t("sendChallengeAlert")}
            </SubmitButton>
          </>
        }
      >
        <form
          noValidate
          id="challenge-alert-form"
          onSubmit={send}
          className="space-y-(--space-within-section)"
        >
          {canTargetParticipants && (
            <label className="flex items-center gap-2 text-sm" htmlFor="alert-all-participants">
              <Checkbox
                checked={allParticipants}
                id="alert-all-participants"
                onCheckedChange={(checked) => setAllParticipants(checked === true)}
              />
              {t("challengeAlertAllParticipants")}
            </label>
          )}
          <MultilingualInput
            id="alert-title"
            label={t("challengeAlertTitle")}
            required
            value={title}
            onChange={setTitle}
            errorId={checked && titleMissing ? "alert-title-error" : undefined}
          />
          {checked && titleMissing && (
            <FieldError id="alert-title-error">{t("allLanguagesRequired")}</FieldError>
          )}
          <MultilingualInput
            id="alert-body"
            label={t("messageLabel")}
            required
            textarea
            value={body}
            onChange={setBody}
            errorId={checked && bodyMissing ? "alert-body-error" : undefined}
          />
          {checked && bodyMissing && (
            <FieldError id="alert-body-error">{t("allLanguagesRequired")}</FieldError>
          )}
        </form>
      </SidePanelEditor>
    </>
  );
}
