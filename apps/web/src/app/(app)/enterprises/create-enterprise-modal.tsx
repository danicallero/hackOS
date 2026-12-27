"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Form } from "@/components/ui/form";
import { api, apiUpload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal } from "@/lib/datetime";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { invalidateServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import {
  descriptionPayload,
  type EnterpriseFormValues,
  EnterpriseKindPriorityFields,
  EnterpriseProfileFields,
  enterpriseFormSchema,
} from "./enterprise-form-fields";
import { LogoSlot } from "./logo-slot";

export function CreateEnterpriseModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: Enterprise) => void | Promise<void>;
}) {
  const { t } = useLocale();
  const form = useForm<EnterpriseFormValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(enterpriseFormSchema),
    defaultValues: {
      name: "",
      website: "",
      logoUrl: "",
      logoNegativeUrl: "",
      description: { en: "", es: "", gl: "" },
      priority: "",
      kind: "sponsor",
      visibility: "hidden",
      availableFrom: "",
      representativeLimit: "",
    },
  });
  const { reset } = form;
  const offerTranslations = useOfferTranslations();
  const [defaultLogo, setDefaultLogo] = useState<File | null>(null);
  const [darkLogo, setDarkLogo] = useState<File | null>(null);
  const defaultPreview = useObjectUrl(defaultLogo);
  const darkPreview = useObjectUrl(darkLogo);
  const [scheduledPublish, setScheduledPublish] = useState(false);

  useEffect(() => {
    if (open) {
      reset();
      setDefaultLogo(null);
      setDarkLogo(null);
      setScheduledPublish(false);
    }
  }, [open, reset]);

  async function uploadLogo(enterpriseId: number, file: File, variant: "default" | "negative") {
    const data = new FormData();
    data.append("file", file);
    await apiUpload(`/api/enterprises/${enterpriseId}/logo?variant=${variant}`, data);
  }

  async function onSubmit(values: EnterpriseFormValues) {
    try {
      const created = await api.post<Enterprise>("/api/enterprises", {
        name: values.name,
        website: values.website || null,
        logoUrl: values.logoUrl || null,
        logoNegativeUrl: values.logoNegativeUrl || null,
        ...descriptionPayload(values.description),
        priority: values.priority ? Number(values.priority) : null,
        kind: values.kind,
        visibility: values.visibility,
        availableFrom: fromDatetimeLocal(values.availableFrom),
      });
      try {
        if (defaultLogo) await uploadLogo(created.id, defaultLogo, "default");
        if (darkLogo) await uploadLogo(created.id, darkLogo, "negative");
      } catch (err) {
        toast.error(apiErrorText(err, t, t("couldNotUploadLogo")), t("uploadLogo"));
      }
      toast.success(t("enterpriseCreated"), { compactTitle: t("toastCreateCompany") });
      await onCreated(created);
      offerTranslations({
        type: "enterprise",
        id: created.id,
        content: { description: created.description_i18n },
        onApproved: () => invalidateServerState(["enterprise", created.id]),
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCreateEnterprise")), t("toastCreateCompany"));
    }
  }

  return (
    <SidePanelEditor
      open={open}
      pending={form.formState.isSubmitting}
      onOpenChange={onOpenChange}
      icon={BuildingsIcon}
      title={t("createEnterprise")}
      footer={
        <SubmitButton form="create-enterprise-form" pending={form.formState.isSubmitting}>
          {t("createEnterprise")}
        </SubmitButton>
      }
    >
      <Form {...form}>
        <form
          noValidate
          id="create-enterprise-form"
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-(--space-within-section)"
        >
          <EnterpriseProfileFields form={form} />
          <div className="grid items-start gap-(--space-within-section) border-t pt-5">
            <LogoSlot
              control={form.control}
              variant="default"
              preview={defaultPreview}
              hasLogo={defaultLogo !== null}
              disabled={form.formState.isSubmitting}
              onFile={(_body, file) => setDefaultLogo(file)}
              onRemove={() => setDefaultLogo(null)}
            />
            <LogoSlot
              control={form.control}
              variant="negative"
              preview={darkPreview ?? defaultPreview}
              hasLogo={darkLogo !== null}
              disabled={form.formState.isSubmitting}
              onFile={(_body, file) => setDarkLogo(file)}
              onRemove={() => setDarkLogo(null)}
            />
          </div>
          <div className="space-y-(--space-within-section) border-t pt-5">
            <EnterpriseKindPriorityFields form={form} />
            <PublicationFormFields
              id="enterprise-publication"
              form={form}
              scheduled={scheduledPublish}
              setScheduled={setScheduledPublish}
            />
          </div>
        </form>
      </Form>
    </SidePanelEditor>
  );
}

function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}
