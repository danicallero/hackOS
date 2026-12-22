"use client";

import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

type Localized = Record<"en" | "es" | "gl", string>;
const empty: Localized = { en: "", es: "", gl: "" };
const languageKeys = {
  en: "challengeAlertLanguageEn",
  es: "challengeAlertLanguageEs",
  gl: "challengeAlertLanguageGl",
} as const;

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
  const [title, setTitle] = useState<Localized>(empty);
  const [body, setBody] = useState<Localized>(empty);
  const [allParticipants, setAllParticipants] = useState(false);
  const [sending, setSending] = useState(false);
  const complete =
    Object.values(title).every((value) => value.trim()) &&
    Object.values(body).every((value) => value.trim());

  async function send(event: React.FormEvent) {
    event.preventDefault();
    // The panel is portaled out of the challenge editor's form, but React still bubbles submit to it.
    event.stopPropagation();
    if (!complete || sending) return;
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
      setTitle(empty);
      setBody(empty);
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
        open={open}
        onOpenChange={(next) => {
          if (!sending) setOpen(next);
        }}
        title={t("sendChallengeAlert")}
        description={t("challengeAlertRecipients")}
        footer={
          <SubmitButton form="challenge-alert-form" disabled={!complete} pending={sending}>
            {sending ? t("sending") : t("send")}
          </SubmitButton>
        }
      >
        <form id="challenge-alert-form" onSubmit={send} className="space-y-(--page-section-gap)">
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
          {(["en", "es", "gl"] as const).map((language) => (
            <fieldset className="space-y-4" key={language}>
              <legend className="type-subheading">{t(languageKeys[language])}</legend>
              <div className="space-y-2">
                <Label htmlFor={`alert-title-${language}`}>{t("challengeAlertTitle")}</Label>
                <Input
                  id={`alert-title-${language}`}
                  onChange={(event) =>
                    setTitle((value) => ({ ...value, [language]: event.target.value }))
                  }
                  value={title[language]}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`alert-body-${language}`}>{t("messageLabel")}</Label>
                <Textarea
                  id={`alert-body-${language}`}
                  onChange={(event) =>
                    setBody((value) => ({ ...value, [language]: event.target.value }))
                  }
                  value={body[language]}
                />
              </div>
            </fieldset>
          ))}
        </form>
      </SidePanelEditor>
    </>
  );
}
