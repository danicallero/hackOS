"use client";

// Both logo variants as previews, each with its own upload, removal and URL
// (H43, H44). Uploads and removals apply at once; a typed URL saves with the form.

import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { api, apiUpload } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { EnterpriseFormValues } from "../enterprise-form-fields";
import { type Enterprise, LOGO_ACCEPT, LOGO_CONTENT_TYPES } from "../shared";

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
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<"upload" | "remove" | null>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const dark = variant === "negative";
  const name = dark ? "logoNegativeUrl" : "logoUrl";
  const label = t(dark ? "logoDarkBackground" : "logoLightBackground");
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

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset the input so re-selecting the same file fires change again.
    event.target.value = "";
    if (!file) return;
    if (!LOGO_CONTENT_TYPES.includes(file.type as (typeof LOGO_CONTENT_TYPES)[number])) {
      toast.error(t("unsupportedFileType"), t("uploadLogo"));
      return;
    }
    const body = new FormData();
    body.append("file", file);
    void apply("upload", () =>
      apiUpload(`/api/enterprises/${enterprise.id}/logo?variant=${variant}`, body),
    );
  }

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div
        className={cn(
          "flex h-28 items-center justify-center rounded-lg border p-4",
          dark ? "bg-neutral-900" : "bg-white",
        )}
      >
        {preview && (
          // biome-ignore lint/performance/noImgElement: stored logos live on arbitrary hosts
          <img src={preview} alt={label} className="max-h-full max-w-full object-contain" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending !== null}
          loading={pending === "upload"}
          aria-label={`${stored ? t("replaceLogo") : t("uploadLogo")}: ${label}`}
          onClick={() => input.current?.click()}
        >
          <UploadSimpleIcon aria-hidden="true" className="size-4" />
          {stored ? t("replaceLogo") : t("uploadLogo")}
        </Button>
        {stored && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending !== null}
            loading={pending === "remove"}
            onClick={() =>
              void apply("remove", () =>
                api.patch(`/api/enterprises/${enterprise.id}`, { [name]: null }),
              )
            }
          >
            {t("logoRemove")}
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-0"
          aria-expanded={urlOpen}
          onClick={() => setUrlOpen((open) => !open)}
        >
          {t("logoUseUrl")}
        </Button>
      </div>
      <FormField
        control={form.control}
        name={name}
        render={({ field, fieldState }) =>
          urlOpen || fieldState.error ? (
            <FormItem>
              <FormControl>
                <Input
                  type="url"
                  aria-label={t(dark ? "darkBackgroundLogoUrlLabel" : "logoUrlLabel")}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          ) : (
            <span hidden />
          )
        }
      />
      <input ref={input} type="file" accept={LOGO_ACCEPT} className="hidden" onChange={onFile} />
    </fieldset>
  );
}
