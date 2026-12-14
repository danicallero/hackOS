"use client";

// Both logo variants as previews, each with its own upload, removal and URL
// (H43, H44). Uploads and removals apply at once; a typed URL saves with the form.

import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { api, apiUpload } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EnterpriseFormValues } from "../enterprise-form-fields";
import { LogoSlot } from "../logo-slot";
import type { Enterprise } from "../shared";

type Variant = "default" | "negative";

export function LogoFields({
  form,
  enterprise,
  onChanged,
}: {
  form: UseFormReturn<EnterpriseFormValues>;
  enterprise: Enterprise;
  onChanged: () => void | Promise<void>;
}) {
  // The API answers the light logo as the dark one when no dark logo is stored.
  const ownDark =
    enterprise.logo_negative_url !== enterprise.logo_url ? enterprise.logo_negative_url : null;
  const shared = { form, enterprise, onChanged };
  return (
    <div className="grid items-start gap-5 sm:grid-cols-2">
      <LogoVariant {...shared} variant="default" stored={enterprise.logo_url} />
      <LogoVariant {...shared} variant="negative" stored={ownDark} />
    </div>
  );
}

function LogoVariant({
  form,
  enterprise,
  onChanged,
  variant,
  stored,
}: {
  form: UseFormReturn<EnterpriseFormValues>;
  enterprise: Enterprise;
  onChanged: () => void | Promise<void>;
  variant: Variant;
  stored: string | null;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState<"upload" | "remove" | null>(null);
  const dark = variant === "negative";
  const name = dark ? "logoNegativeUrl" : "logoUrl";
  const preview = stored ?? (dark ? enterprise.logo_url : null);

  async function apply(action: "upload" | "remove", request: () => Promise<unknown>) {
    setPending(action);
    try {
      await request();
      // The stored value replaces whatever URL was typed for this variant.
      form.resetField(name);
      await onChanged();
      if (action === "upload") {
        toast.success(dark ? t("darkLogoUpdated") : t("logoUpdated"), {
          compactTitle: t("uploadLogo"),
        });
      }
    } catch (err) {
      if (action === "upload") {
        toast.error(errorText(err, t, t("couldNotUploadLogo")), t("uploadLogo"));
      } else {
        toast.error(apiErrorText(err, t, t("couldNotSaveEnterprise")), t("logoRemove"));
      }
    } finally {
      setPending(null);
    }
  }

  return (
    <LogoSlot
      form={form}
      variant={variant}
      preview={preview}
      hasLogo={Boolean(stored)}
      pending={pending}
      onFile={(body) =>
        void apply("upload", () =>
          apiUpload(`/api/enterprises/${enterprise.id}/logo?variant=${variant}`, body),
        )
      }
      onRemove={() =>
        void apply("remove", () => api.patch(`/api/enterprises/${enterprise.id}`, { [name]: null }))
      }
    />
  );
}
