"use client";

// H43, H44

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Modal } from "@/components/common/modal";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { useAppForm } from "@/hooks/use-app-form";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { asI18n } from "@/lib/challenges";
import type { Enterprise } from "@/lib/enterprises";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  descriptionPayload,
  EnterpriseDescriptionField,
  type EnterpriseDialogValues,
  enterpriseFormSchema,
} from "../enterprise-form-fields";
import { LogoFields } from "./logo-fields";

export type EnterpriseDialogKind = "description" | "logo";

const TITLES: Record<EnterpriseDialogKind, MessageKey> = {
  description: "editDescription",
  logo: "logoTitle",
};

const dialogSchema = enterpriseFormSchema.pick({
  logoUrl: true,
  logoNegativeUrl: true,
  description: true,
});
function toFormValues(e: Enterprise): EnterpriseDialogValues {
  return {
    logoUrl: e.logo_url ?? "",
    logoNegativeUrl: e.logo_negative_url === e.logo_url ? "" : (e.logo_negative_url ?? ""),
    description: asI18n(e.description_i18n, e.description ?? ""),
  };
}

/** Saving never sends, or is blocked by, the other dialog's fields. */
const DIALOG_KEYS = {
  description: ["description"],
  logo: ["logoUrl", "logoNegativeUrl"],
} as const;

function patchOf(kind: EnterpriseDialogKind, values: EnterpriseDialogValues) {
  if (kind === "description") return descriptionPayload(values.description);
  return { logoUrl: values.logoUrl || null, logoNegativeUrl: values.logoNegativeUrl || null };
}

export function EnterpriseDialog({
  open,
  kind,
  enterprise,
  onClose,
  onSaved,
}: {
  open: boolean;
  kind: EnterpriseDialogKind;
  enterprise: Enterprise;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { t } = useLocale();
  const form = useAppForm<EnterpriseDialogValues>({
    resolver: zodResolver(dialogSchema),
    defaultValues: toFormValues(enterprise),
  });
  const { reset } = form;
  const { isDirty } = form.formState;
  const offerTranslations = useOfferTranslations();
  const [saving, setSaving] = useState(false);
  useUnsavedChangesGuard(open && isDirty);

  // A logo upload changes the record under the open form; typed values stay.
  useEffect(() => {
    reset(toFormValues(enterprise), { keepDirtyValues: true });
  }, [enterprise, reset]);

  async function close() {
    if (await confirmDiscardUnsavedChanges(isDirty)) onClose();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!(await form.trigger(DIALOG_KEYS[kind]))) return;
    setSaving(true);
    try {
      const saved = await api.patch<Enterprise>(
        `/api/enterprises/${enterprise.id}`,
        patchOf(kind, form.getValues()),
      );
      await onSaved();
      toast.success(t("enterpriseUpdated"), { compactTitle: t("toastSaveCompany") });
      onClose();
      if (kind === "description")
        offerTranslations({
          type: "enterprise",
          id: enterprise.id,
          content: { description: saved.description_i18n },
          onApproved: () => void onSaved(),
        });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveEnterprise")), t("toastSaveCompany"));
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      pending={saving}
      dirty={isDirty}
      onOpenChange={(open) => {
        if (!open) void close();
      }}
      title={t(TITLES[kind])}
      footer={
        // Uploads and removals apply at once, so only a typed URL needs saving.
        kind !== "logo" || isDirty ? (
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={() => void close()}>
              {t("cancel")}
            </Button>
            <SubmitButton form="enterprise-dialog" pending={saving}>
              {t("saveChanges")}
            </SubmitButton>
          </>
        ) : undefined
      }
    >
      <Form {...form}>
        <form
          id="enterprise-dialog"
          onSubmit={submit}
          noValidate
          className="space-y-(--space-within-section) pb-1"
        >
          {kind === "description" && <EnterpriseDescriptionField control={form.control} />}
          {kind === "logo" && (
            <LogoFields form={form} enterprise={enterprise} onChanged={onSaved} />
          )}
        </form>
      </Form>
    </Modal>
  );
}
