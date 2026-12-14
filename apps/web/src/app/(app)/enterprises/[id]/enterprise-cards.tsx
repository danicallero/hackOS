"use client";

// Enterprise profile (H43/H44): sponsors:manage edits a sponsor's full profile,
// a representative only their own presentation fields.

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { FormActions } from "@/components/common/form-actions";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import { SectionCard } from "@/components/common/section-card";
import { Form } from "@/components/ui/form";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { asI18n } from "@/lib/challenges";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  descriptionPayload,
  type EnterpriseFormValues,
  EnterpriseKindPriorityFields,
  EnterpriseProfileFields,
  enterpriseFormSchema,
} from "../enterprise-form-fields";
import type { Enterprise } from "../shared";
import { LogoFields } from "./logo-fields";
import { PublicationSummary } from "./publication-summary";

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
  };
}

// ── Profile edit (updateEnterpriseBody) ──────────────────────────────────────

export function EditCard({
  enterprise,
  canManage,
  onSaved,
}: {
  enterprise: Enterprise;
  canManage: boolean;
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
  const { isDirty, isSubmitting } = form.formState;
  const [saveFailed, setSaveFailed] = useState(false);
  useUnsavedChangesGuard(isDirty);
  const [scheduledPublish, setScheduledPublish] = useState(
    enterprise.visibility === "hidden" && Boolean(enterprise.available_from),
  );

  // Re-sync when the underlying record changes, keeping what is being typed.
  useEffect(() => {
    reset(toFormValues(enterprise), { keepDirtyValues: true });
    setScheduledPublish(enterprise.visibility === "hidden" && Boolean(enterprise.available_from));
  }, [enterprise, reset]);

  async function onSubmit(values: EnterpriseFormValues) {
    setSaveFailed(false);
    try {
      const ownerPatch = {
        website: values.website || null,
        logoUrl: values.logoUrl || null,
        logoNegativeUrl: values.logoNegativeUrl || null,
        ...descriptionPayload(values.description),
      };
      // Admins may edit the full reveal/identity surface. Sponsor reps submit
      // only OWNER_EDITABLE_KEYS enforced by the API.
      await api.patch<Enterprise>(
        `/api/enterprises/${enterprise.id}`,
        canManage
          ? {
              ...ownerPatch,
              name: values.name,
              priority: values.priority ? Number(values.priority) : null,
              kind: values.kind,
              visibility: values.visibility,
              availableFrom: fromDatetimeLocal(values.availableFrom),
            }
          : ownerPatch,
      );
      reset(values);
      await onSaved();
      toast.success(t("enterpriseUpdated"), { compactTitle: t("toastSaveCompany") });
    } catch (err) {
      setSaveFailed(true);
      toast.error(apiErrorText(err, t, t("couldNotSaveEnterprise")), t("toastSaveCompany"));
    }
  }

  return (
    <Form {...form}>
      <form id="profile-edit" onSubmit={form.handleSubmit(onSubmit)} className="scroll-mt-6">
        <SectionCard
          variant="plain"
          stickyFooter
          footerClassName="mt-4 border-t"
          footer={
            <FormActions
              pending={isSubmitting}
              state={saveFailed ? "error" : isDirty ? "unsaved" : "saved"}
              disabled={!isDirty}
            />
          }
        >
          <div className="space-y-6">
            <section
              aria-labelledby="enterprise-details"
              className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]"
            >
              <h2 id="enterprise-details" className="type-section-title">
                {t("enterpriseDetailsTab")}
              </h2>
              <div className="min-w-0 space-y-5">
                <EnterpriseProfileFields form={form} nameDisabled={!canManage} />
                {canManage && (
                  <div className="grid items-start gap-5 sm:grid-cols-2">
                    <EnterpriseKindPriorityFields form={form} />
                  </div>
                )}
              </div>
            </section>
            <section
              aria-labelledby="enterprise-logos"
              className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] border-t pt-6"
            >
              <h2 id="enterprise-logos" className="type-section-title">
                {t("logoTitle")}
              </h2>
              <div className="min-w-0 space-y-5">
                <LogoFields form={form} enterprise={enterprise} onChanged={onSaved} />
              </div>
            </section>
            <section
              aria-labelledby="enterprise-publication"
              className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] border-t pt-6"
            >
              <h2 id="enterprise-publication" className="type-section-title">
                {t("publicationTitle")}
              </h2>
              <div className="min-w-0 space-y-5">
                {canManage ? (
                  <PublicationFormFields
                    id="enterprise-publication"
                    form={form}
                    scheduled={scheduledPublish}
                    setScheduled={setScheduledPublish}
                  />
                ) : (
                  <PublicationSummary enterprise={enterprise} />
                )}
              </div>
            </section>
          </div>
        </SectionCard>
      </form>
    </Form>
  );
}
