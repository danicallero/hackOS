"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { UserDetail } from "@/lib/types";

/** H7 */
export function useChangeEmail(
  user: UserDetail | null | undefined,
  onChanged: () => Promise<unknown>,
) {
  const { t } = useLocale();
  const canWrite = useCan(CAPABILITIES.USERS_WRITE);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [missing, setMissing] = useState(false);

  async function submit() {
    if (!user) return;
    if (!email.includes("@")) return setMissing(true);
    setPending(true);
    try {
      await api.patch(`/api/users/${user.id}/email`, { email: email.trim().toLowerCase() });
      toast.success(t("primaryEmailChanged"), { compactTitle: t("toastChangeEmail") });
      setOpen(false);
      setEmail("");
      await onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotChangePrimaryEmail")), t("toastChangeEmail"));
    } finally {
      setPending(false);
    }
  }

  if (!canWrite || !user) return { open: null, menuItem: null, dialog: null };
  return {
    open: () => setOpen(true),
    menuItem: (
      <DropdownMenuItem onSelect={() => setOpen(true)}>
        <EnvelopeSimpleIcon aria-hidden="true" />
        {t("changeEmailAction")}
      </DropdownMenuItem>
    ),
    dialog: (
      <Modal
        open={open}
        pending={pending}
        onOpenChange={setOpen}
        title={t("changePrimaryEmailTitle")}
        size="sm"
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton form={id} pending={pending}>
              {t("changeEmailAction")}
            </SubmitButton>
          </>
        }
      >
        <form
          id={id}
          noValidate
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Label htmlFor={`${id}-email`} required>
            {t("changePrimaryEmailLabel")}
          </Label>
          <Input
            id={`${id}-email`}
            aria-required
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setMissing(false);
            }}
            placeholder={user.email}
            aria-invalid={missing || undefined}
            aria-describedby={missing ? `${id}-error` : undefined}
          />
          {missing && <FieldError id={`${id}-error`}>{t("emailRequired")}</FieldError>}
          {email.includes("@") && (
            <p className="text-muted-foreground text-sm text-pretty">
              {t("changePrimaryEmailStaffDesc", { email: email.trim() })}
            </p>
          )}
        </form>
      </Modal>
    ),
  };
}
