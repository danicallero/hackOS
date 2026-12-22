"use client";

// H52

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { useId, useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export function SendEmailPanel() {
  const { t, language } = useLocale();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    try {
      await api.post("/api/notifications/test-email", { to, subject, body, language });
      toast.success(t("testEmailSent", { to }), { compactTitle: t("sendEmail") });
      setOpen(false);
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
        onOpenChange={(next) => {
          if (!pending) setOpen(next);
        }}
        title={t("sendEmail")}
        icon={EnvelopeSimpleIcon}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {t("cancel")}
            </Button>
            <SubmitButton
              form={formId}
              pending={pending}
              disabled={!to.includes("@") || !subject.trim() || !body.trim()}
            >
              {t("send")}
            </SubmitButton>
          </>
        }
      >
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="send-email-to">{t("email")}</Label>
            <Input
              id="send-email-to"
              type="email"
              autoComplete="off"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="send-email-subject">{t("titleLabel")}</Label>
            <Input
              id="send-email-subject"
              value={subject}
              maxLength={200}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="send-email-body">{t("messageLabel")}</Label>
            <Textarea
              id="send-email-body"
              rows={10}
              value={body}
              maxLength={5000}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        </form>
      </SidePanelEditor>
    </>
  );
}
