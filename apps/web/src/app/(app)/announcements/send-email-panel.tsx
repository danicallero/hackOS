"use client";

// H52

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { useId, useState } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const BODY_MAX = 5000;

export function SendEmailPanel() {
  const { t, language } = useLocale();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const missing = {
    to: !to.includes("@"),
    subject: !subject.trim(),
    body: !body.trim() || overLimit(body, BODY_MAX),
  };

  const bodyBlank = attempted && !body.trim();

  async function submit() {
    setAttempted(true);
    const firstMissing = (["to", "subject", "body"] as const).find((field) => missing[field]);
    if (firstMissing) {
      document.getElementById(`send-email-${firstMissing}`)?.focus();
      return;
    }
    setPending(true);
    try {
      await api.post("/api/notifications/test-email", { to, subject, body, language });
      toast.success(t("testEmailSent", { to }), { compactTitle: t("sendEmail") });
      setOpen(false);
      setAttempted(false);
      setSubject("");
      setBody("");
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSendTestEmail")), t("sendEmail"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <EnvelopeSimpleIcon aria-hidden="true" className="size-4" />
        {t("sendEmail")}
      </Button>
      <SidePanelEditor
        open={open}
        pending={pending}
        onOpenChange={setOpen}
        title={t("sendEmail")}
        icon={EnvelopeSimpleIcon}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {t("cancel")}
            </Button>
            <SubmitButton form={formId} pending={pending}>
              {t("sendEmail")}
            </SubmitButton>
          </>
        }
      >
        <form
          id={formId}
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="send-email-to" required>
              {t("email")}
            </Label>
            <Input
              id="send-email-to"
              aria-required
              type="email"
              autoComplete="off"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-invalid={attempted && missing.to}
              aria-describedby={attempted && missing.to ? "send-email-to-error" : undefined}
            />
            {attempted && missing.to && (
              <FieldError id="send-email-to-error">{t("invalidEmail")}</FieldError>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="send-email-subject" required>
              {t("titleLabel")}
            </Label>
            <Input
              id="send-email-subject"
              aria-required
              value={subject}
              maxLength={200}
              onChange={(e) => setSubject(e.target.value)}
              aria-invalid={attempted && missing.subject}
              aria-describedby={
                attempted && missing.subject ? "send-email-subject-error" : undefined
              }
            />
            {attempted && missing.subject && (
              <FieldError id="send-email-subject-error">{t("fieldRequired")}</FieldError>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="send-email-body" required>
              {t("messageLabel")}
            </Label>
            <Textarea
              id="send-email-body"
              aria-required
              rows={10}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-invalid={bodyBlank || overLimit(body, BODY_MAX)}
              aria-describedby={`send-email-body-count${bodyBlank ? " send-email-body-error" : ""}`}
            />
            <CharacterCount id="send-email-body-count" value={body} max={BODY_MAX} />
            {bodyBlank && <FieldError id="send-email-body-error">{t("fieldRequired")}</FieldError>}
          </div>
        </form>
      </SidePanelEditor>
    </>
  );
}
