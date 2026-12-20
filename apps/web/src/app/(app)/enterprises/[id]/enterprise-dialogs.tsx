"use client";

// Editing a company (H43, H44): one short dialog per concern. sponsors:manage
// edits everything, a representative only their own presentation fields.

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { useEffect, useState } from "react";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { CompanyMark } from "@/components/common/company-mark";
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
import { asI18n, textForDisplay } from "@/lib/challenges";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { socialLinkText } from "@/lib/directory";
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
        <form id="enterprise-dialog" onSubmit={submit} noValidate className="space-y-5 pb-1">
          {kind === "details" && (
            <>
              <EnterpriseProfileFields form={form} nameDisabled={!canManage} />
              <EnterpriseProfilePreview form={form} />
              {canManage && (
                <>
                  <div className="grid items-start gap-5 sm:grid-cols-2">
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

function EnterpriseProfilePreview({ form }: { form: UseFormReturn<EnterpriseFormValues> }) {
  const { t, language } = useLocale();
  const name = useWatch({ control: form.control, name: "name" });
  const website = useWatch({ control: form.control, name: "website" });
  const logoUrl = useWatch({ control: form.control, name: "logoUrl" });
  const logoNegativeUrl = useWatch({ control: form.control, name: "logoNegativeUrl" });
  const description = useWatch({ control: form.control, name: "description" });
  let websiteHref: string | null = null;
  try {
    const url = new URL(website);
    if (url.protocol === "http:" || url.protocol === "https:") websiteHref = url.href;
  } catch {
    websiteHref = null;
  }
  const displayedDescription = textForDisplay(description, language).trim();

  return (
    <section className="space-y-3 rounded-surface border p-4">
      <h3 className="type-subheading">{t("enterpriseProfilePreview")}</h3>
      <div className="flex min-w-0 items-center gap-4">
        <CompanyMark
          name={name}
          logoUrl={logoUrl || null}
          logoNegativeUrl={logoNegativeUrl || null}
          size="large"
        />
        <div className="min-w-0 space-y-1">
          <h4 className="type-subheading wrap-anywhere">{name || t("name")}</h4>
          {website &&
            (websiteHref ? (
              <div className="inline-flex min-w-0 items-center gap-1 text-sm wrap-anywhere">
                <a
                  href={websiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground hover:underline"
                >
                  {socialLinkText(website)}
                </a>
                <ArrowSquareOutIcon aria-hidden="true" className="size-3.5" />
              </div>
            ) : (
              <p className="text-muted-foreground text-sm wrap-anywhere">{website}</p>
            ))}
        </div>
      </div>
      {displayedDescription && (
        <p className="max-w-prose whitespace-pre-line text-sm text-pretty wrap-anywhere">
          {displayedDescription}
        </p>
      )}
    </section>
  );
}
