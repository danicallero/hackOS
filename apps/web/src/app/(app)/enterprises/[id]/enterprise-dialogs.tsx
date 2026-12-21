"use client";

// Editing a company (H43, H44): one short dialog per concern. sponsors:manage
// edits everything, a representative only their own presentation fields.

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Form } from "@/components/ui/form";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { asI18n } from "@/lib/challenges";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  descriptionPayload,
  type EnterpriseFormValues,
  EnterpriseKindPriorityFields,
  EnterpriseProfileFields,
  EnterpriseRepresentativeLimitField,
  enterpriseFormSchema,
} from "../enterprise-form-fields";
import type { Enterprise } from "../shared";
import { LogoFields } from "./logo-fields";

export type EnterpriseDialogKind = "details" | "logo";

const TITLES: Record<EnterpriseDialogKind, MessageKey> = {
  details: "enterpriseDetailsTab",
  logo: "logoTitle",
};

function toFormValues(e: Enterprise): EnterpriseFormValues {
  return {
    name: e.name,
    website: e.website ?? "",
    logoUrl: e.logo_url ?? "",
    logoNegativeUrl: e.logo_negative_url === e.logo_url ? "" : (e.logo_negative_url ?? ""),
    description: asI18n(e.description_i18n, e.description ?? ""),
    priority: e.priority != null ? String(e.priority) : "",
    kind: e.kind,
    visibility: e.visibility,
    availableFrom: toDatetimeLocal(e.available_from),
    representativeLimit: e.representative_limit != null ? String(e.representative_limit) : "",
  };
}

/** The fields a dialog owns: saving never sends, or is blocked by, another's. */
function dialogKeys(kind: EnterpriseDialogKind, canManage: boolean) {
  if (kind === "logo") return ["logoUrl", "logoNegativeUrl"] as const;
  return canManage
    ? ([
        "website",
        "description",
        "name",
        "kind",
        "priority",
        "representativeLimit",
        "visibility",
        "availableFrom",
      ] as const)
    : (["website", "description"] as const);
}

function patchOf(values: EnterpriseFormValues, keys: readonly (keyof EnterpriseFormValues)[]) {
  const value: Record<keyof EnterpriseFormValues, () => object> = {
    name: () => ({ name: values.name }),
    website: () => ({ website: values.website || null }),
    logoUrl: () => ({ logoUrl: values.logoUrl || null }),
    logoNegativeUrl: () => ({ logoNegativeUrl: values.logoNegativeUrl || null }),
    description: () => descriptionPayload(values.description),
    priority: () => ({ priority: values.priority ? Number(values.priority) : null }),
    kind: () => ({ kind: values.kind }),
    visibility: () => ({ visibility: values.visibility }),
    availableFrom: () => ({ availableFrom: fromDatetimeLocal(values.availableFrom) }),
    representativeLimit: () => ({
      representativeLimit: values.representativeLimit ? Number(values.representativeLimit) : null,
    }),
  };
  return Object.assign({}, ...keys.map((key) => value[key]()));
}

export function EnterpriseDialog({
  open,
  kind,
  enterprise,
  canManage,
  onClose,
  onSaved,
}: {
  open: boolean;
  kind: EnterpriseDialogKind;
  enterprise: Enterprise;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { t } = useLocale();
  const form = useForm<EnterpriseFormValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(enterpriseFormSchema),
    defaultValues: toFormValues(enterprise),
  });
  const { reset } = form;
  const { isDirty } = form.formState;
  const [saving, setSaving] = useState(false);
  const [scheduled, setScheduled] = useState(
    enterprise.visibility === "hidden" && Boolean(enterprise.available_from),
  );
  useUnsavedChangesGuard(open && isDirty);

  // A logo upload changes the record under the open form; typed values stay.
  useEffect(() => {
    reset(toFormValues(enterprise), { keepDirtyValues: true });
  }, [enterprise, reset]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const keys = dialogKeys(kind, canManage);
    if (!(await form.trigger(keys))) return;
    setSaving(true);
    try {
      await api.patch(`/api/enterprises/${enterprise.id}`, patchOf(form.getValues(), keys));
      await onSaved();
      toast.success(t("enterpriseUpdated"), { compactTitle: t("toastSaveCompany") });
      onClose();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveEnterprise")), t("toastSaveCompany"));
      setSaving(false);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={async (open) => {
        if (!open && !saving && (await confirmDiscardUnsavedChanges(isDirty))) onClose();
      }}
      title={t(TITLES[kind])}
      size="wide"
      footer={
        // Uploads and removals apply at once, so only a typed URL needs saving.
        kind !== "logo" || isDirty ? (
          <SubmitButton form="enterprise-dialog" pending={saving}>
            {t("save")}
          </SubmitButton>
        ) : undefined
      }
    >
      <Form {...form}>
        <form
          id="enterprise-dialog"
          onSubmit={submit}
          noValidate
          className="space-y-(--page-section-gap) pb-1"
        >
          {kind === "details" && (
            <>
              <EnterpriseProfileFields form={form} nameDisabled={!canManage} />
              {canManage && (
                <>
                  <div className="grid items-start gap-(--page-section-gap) sm:grid-cols-2">
                    <EnterpriseKindPriorityFields form={form} />
                    <EnterpriseRepresentativeLimitField form={form} />
                  </div>
                  <PublicationFormFields
                    id="enterprise-publication"
                    form={form}
                    scheduled={scheduled}
                    setScheduled={setScheduled}
                  />
                </>
              )}
            </>
          )}
          {kind === "logo" && (
            <LogoFields form={form} enterprise={enterprise} onChanged={onSaved} />
          )}
        </form>
      </Form>
    </SidePanelEditor>
  );
}
