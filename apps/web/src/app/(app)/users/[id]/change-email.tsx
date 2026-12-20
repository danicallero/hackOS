"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { UserDetail } from "@/lib/types";

/** H7: staff replace a person's sign-in email; a rare action, so it lives in the record menu. */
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

  async function submit() {
    if (!user) return;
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

  if (!canWrite || !user) return { menuItem: null, dialog: null };
  return {
    menuItem: (
      <DropdownMenuItem onSelect={() => setOpen(true)}>
        <EnvelopeSimpleIcon aria-hidden="true" />
        {t("changeEmailAction")}
      </DropdownMenuItem>
    ),
    dialog: (
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t("changePrimaryEmailTitle")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton form={id} pending={pending} disabled={!email.includes("@")}>
              {t("change")}
            </SubmitButton>
          </>
        }
      >
        <form
          id={id}
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Label htmlFor={`${id}-email`}>{t("changePrimaryEmailLabel")}</Label>
          <Input
            id={`${id}-email`}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={user.email}
          />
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
