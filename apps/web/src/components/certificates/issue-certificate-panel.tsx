"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Certificate, certificateTypesApi } from "@/lib/certificates";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { HoursInput } from "./hours-input";

const FORM_ID = "issue-certificate-form";

/** #1083: a named guest has no account and is kept in the settings register. */
export function IssueCertificatePanel({
  userId,
  onIssued,
  variant = "outline",
}: {
  userId?: number;
  onIssued?: () => void;
  /** `default` only where this is the page's create action. */
  variant?: "default" | "outline";
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(false);
  const presence = useOverlayPresence(open);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <PlusIcon aria-hidden="true" />
        {t("certificateIssueConfigured")}
      </Button>
      {presence.value && (
        <IssueForm
          key={presence.key}
          open={presence.open}
          onClose={() => setOpen(false)}
          userId={userId}
          initialLanguage={language}
          onIssued={onIssued}
        />
      )}
    </>
  );
}

function IssueForm({
  open,
  onClose,
  userId,
  initialLanguage,
  onIssued,
}: {
  open: boolean;
  onClose: () => void;
  userId?: number;
  initialLanguage: Language;
  onIssued?: () => void;
}) {
  const { t, language } = useLocale();
  const types = useServerResource(["certificate-types"], certificateTypesApi.list);
  const [typeId, setTypeId] = useState("");
  const [recipient, setRecipient] = useState(userId == null ? "" : String(userId));
  const [guest, setGuest] = useState(false);
  const [name, setName] = useState("");
  const [activity, setActivity] = useState("");
  const [locale, setLocale] = useState<Language>(initialLanguage);
  const [documentKind, setDocumentKind] = useState<"dni_nie" | "passport">("dni_nie");
  const [documentNumber, setDocumentNumber] = useState("");
  const [includeId, setIncludeId] = useState(false);
  const [hours, setHours] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<Certificate | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const enabled = types.data?.items.filter((type) => type.enabled) ?? [];
  const selected = enabled.find((type) => String(type.id) === typeId);
  const identity =
    selected?.identityPolicy === "required" ||
    (selected?.identityPolicy === "optional" && includeId);
  const typeMissing = submitted && !selected;
  const recipientMissing = submitted && (guest ? !name.trim() : !recipient);
  const activityMissing = submitted && Boolean(selected?.requiresActivity) && !activity.trim();
  const documentMissing = submitted && identity && guest && !documentNumber.trim();
  const hoursInvalid = submitted && hours !== "" && !(Number(hours) > 0 && Number(hours) <= 999);
  const asksReason =
    Boolean(selected?.attendancePolicy && hours.trim()) ||
    Boolean(selected?.requiresEventEnd) ||
    Boolean(selected && selected.demoRequirement !== "none");
  const reasonRequired = Boolean(hours.trim());
  const reasonMissing = submitted && asksReason && reasonRequired && !reason.trim();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (
      !selected ||
      (guest ? !name.trim() : !recipient) ||
      (selected.requiresActivity && !activity.trim()) ||
      (identity && guest && !documentNumber.trim()) ||
      (hours !== "" && !(Number(hours) > 0 && Number(hours) <= 999)) ||
      (asksReason && reasonRequired && !reason.trim())
    ) {
      focusFirstInvalid(document.getElementById(FORM_ID));
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = await certificateTypesApi.issue({
        typeId: selected.id,
        locale,
        ...(guest ? { guestName: name.trim() } : { userId: Number(recipient) }),
        ...(activity.trim() ? { activityName: activity.trim() } : {}),
        ...(hours.trim() ? { certifiedHours: Number(hours) } : {}),
        ...(reason.trim() ? { overrideReason: reason.trim() } : {}),
        includeIdentification: identity,
        ...(identity && documentNumber.trim()
          ? { documentKind, documentNumber: documentNumber.trim() }
          : {}),
      });
      setIssued(result);
      onIssued?.();
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotUseCertificate")));
    } finally {
      setPending(false);
    }
  }
  return (
    <SidePanelEditor
      open={open}
      pending={pending}
      dirty={issued ? false : undefined}
      onOpenChange={(next) => !next && onClose()}
      title={t("certificateIssueConfigured")}
      size="wide"
      footer={
        issued ? (
          <>
            <Button variant="outline" onClick={() => setIssued(null)}>
              {t("certificateIssueAnother")}
            </Button>
            <Button onClick={onClose}>{t("close")}</Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose} disabled={pending}>
              {t("cancel")}
            </Button>
            <SubmitButton form={FORM_ID} pending={pending}>
              {t("certificateIssueAction")}
            </SubmitButton>
          </>
        )
      }
    >
      {issued ? (
        <div className="space-y-2" role="status">
          <p>{t("certificateIssuedToast")}</p>
          <p className="text-sm text-muted-foreground">{t("certificateGuestRegisterHelp")}</p>
        </div>
      ) : (
        <form
          id={FORM_ID}
          noValidate
          onSubmit={(event) => void submit(event)}
          className="space-y-(--page-section-gap)"
        >
          {error && <ContextualError message={error} />}
          {Boolean(types.error) && (
            <ContextualError
              message={apiErrorText(types.error, t, t("couldNotLoadCertificates"))}
              onRetry={types.reload}
            />
          )}
          <fieldset disabled={pending} className="space-y-(--page-section-gap)">
            <div className="grid content-start gap-2">
              <Label htmlFor="issue-certificate-type" required>
                {t("certificateType")}
              </Label>
              <EntityCombobox
                id="issue-certificate-type"
                options={enabled}
                value={typeId}
                onChange={(id) => {
                  setTypeId(id);
                  setIssued(null);
                  setGuest(false);
                  setDocumentNumber("");
                  setIncludeId(false);
                  setHours("");
                  setReason("");
                  setActivity("");
                }}
                getId={(type) => type.id}
                getLabel={(type) => type.name[language]}
                aria-labelledby="issue-certificate-type-label"
                aria-required
                aria-invalid={typeMissing || undefined}
                aria-describedby={typeMissing ? "issue-certificate-type-error" : undefined}
              />
              {typeMissing && (
                <FieldError id="issue-certificate-type-error">{t("fieldRequired")}</FieldError>
              )}
            </div>
            {selected?.allowGuests && userId == null && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="issue-guest"
                  checked={guest}
                  onCheckedChange={(v) => setGuest(v === true)}
                />
                <Label htmlFor="issue-guest">{t("certificateGuestRecipient")}</Label>
              </div>
            )}
            {guest ? (
              <div className="grid content-start gap-2">
                <Label htmlFor="issue-recipient-name" required>
                  {t("certificateRecipientName")}
                </Label>
                <Input
                  id="issue-recipient-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={400}
                  required
                  aria-invalid={recipientMissing || undefined}
                  aria-describedby={recipientMissing ? "issue-recipient-error" : undefined}
                />
                {recipientMissing && (
                  <FieldError id="issue-recipient-error">{t("fieldRequired")}</FieldError>
                )}
              </div>
            ) : userId == null ? (
              <div className="grid content-start gap-2">
                <Label htmlFor="issue-recipient-account" required>
                  {t("certificateRecipientAccount")}
                </Label>
                <UserPicker
                  id="issue-recipient-account"
                  value={recipient}
                  onChange={setRecipient}
                  search={async (q) =>
                    (
                      await api.get<{
                        items: import("@/components/common/user-picker").UserOption[];
                      }>("/api/certificates/recipients", { query: { q } })
                    ).items
                  }
                  aria-required
                  aria-invalid={recipientMissing || undefined}
                  aria-describedby={recipientMissing ? "issue-recipient-error" : undefined}
                />
                {recipientMissing && (
                  <FieldError id="issue-recipient-error">{t("fieldRequired")}</FieldError>
                )}
              </div>
            ) : null}
            {selected?.requiresActivity && (
              <div className="grid content-start gap-2">
                <Label htmlFor="issue-activity" required>
                  {t("certificateTalkActivity")}
                </Label>
                <Input
                  id="issue-activity"
                  value={activity}
                  onChange={(e) => setActivity(e.target.value)}
                  maxLength={500}
                  required
                  aria-invalid={activityMissing}
                  aria-describedby={activityMissing ? "issue-activity-error" : undefined}
                />
                {activityMissing && (
                  <FieldError id="issue-activity-error">{t("fieldRequired")}</FieldError>
                )}
              </div>
            )}
            {selected?.identityPolicy === "optional" && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="issue-identification"
                  checked={includeId}
                  onCheckedChange={(v) => setIncludeId(v === true)}
                />
                <Label htmlFor="issue-identification">
                  {t("certificateIncludeIdentification")}
                </Label>
              </div>
            )}
            {identity && (
              <div className="grid items-start gap-x-4 gap-y-(--page-section-gap) sm:grid-cols-2">
                <div className="grid content-start gap-2">
                  <Label htmlFor="issue-document-kind">{t("certificateDocumentKind")}</Label>
                  <Select
                    value={documentKind}
                    onValueChange={(v) => setDocumentKind(v as typeof documentKind)}
                  >
                    <SelectTrigger id="issue-document-kind" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dni_nie">DNI/NIE</SelectItem>
                      <SelectItem value="passport">{t("certificatePassport")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid content-start gap-2">
                  <Label htmlFor="issue-document-number" required={guest}>
                    {t("certificateDocumentNumber")}
                  </Label>
                  <Input
                    id="issue-document-number"
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    maxLength={100}
                    required={guest}
                    aria-invalid={documentMissing}
                    aria-describedby={documentMissing ? "issue-document-number-error" : undefined}
                  />
                  {documentMissing && (
                    <FieldError id="issue-document-number-error">{t("fieldRequired")}</FieldError>
                  )}
                </div>
              </div>
            )}
            <div className="grid items-start gap-x-4 gap-y-(--page-section-gap) sm:grid-cols-2">
              <div className="grid content-start gap-2">
                <Label htmlFor="issue-certificate-language" required>
                  {t("language")}
                </Label>
                <Select value={locale} onValueChange={(v) => setLocale(v as Language)}>
                  <SelectTrigger id="issue-certificate-language" aria-required className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGS.map((lang) => (
                      <SelectItem key={lang} value={lang}>
                        {languageName(lang)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {selected?.legacyVariant !== "accepted_spot" && (
                <div className="grid content-start gap-2">
                  <Label htmlFor="issue-certificate-hours">{t("certificateCertifiedHours")}</Label>
                  <HoursInput
                    id="issue-certificate-hours"
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    aria-invalid={hoursInvalid}
                    aria-describedby={hoursInvalid ? "issue-certificate-hours-error" : undefined}
                  />
                  {hoursInvalid && (
                    <FieldError id="issue-certificate-hours-error">
                      {t("fieldMustBeNumber")}
                    </FieldError>
                  )}
                </div>
              )}
            </div>
            {asksReason && (
              <div className="grid content-start gap-2">
                <Label htmlFor="issue-certificate-reason" required={reasonRequired}>
                  {t("certificateOverrideReason")}
                </Label>
                <Input
                  id="issue-certificate-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={2000}
                  required={reasonRequired}
                  aria-invalid={reasonMissing}
                  aria-describedby={reasonMissing ? "issue-certificate-reason-error" : undefined}
                />
                {reasonMissing && (
                  <FieldError id="issue-certificate-reason-error">{t("fieldRequired")}</FieldError>
                )}
              </div>
            )}
          </fieldset>
        </form>
      )}
    </SidePanelEditor>
  );
}
