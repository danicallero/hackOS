"use client";

// One logo variant: preview, file, removal and optional URL (H43, H44).

import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { EnterpriseFormValues } from "./enterprise-form-fields";
import { LOGO_ACCEPT, LOGO_CONTENT_TYPES } from "./shared";

export function LogoSlot({
  form,
  variant,
  preview,
  hasLogo,
  pending = null,
  disabled = false,
  onFile,
  onRemove,
}: {
  form: UseFormReturn<EnterpriseFormValues>;
  variant: "default" | "negative";
  preview: string | null;
  hasLogo: boolean;
  pending?: "upload" | "remove" | null;
  disabled?: boolean;
  onFile: (body: FormData, file: File) => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const dark = variant === "negative";
  const name = dark ? "logoNegativeUrl" : "logoUrl";
  const label = t(dark ? "logoDarkBackground" : "logoLightBackground");

  function selectFile(event: React.ChangeEvent<HTMLInputElement>) {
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
    onFile(body, file);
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
          disabled={disabled || pending !== null}
          loading={pending === "upload"}
          aria-label={`${hasLogo ? t("replaceLogo") : t("uploadLogo")}: ${label}`}
          onClick={() => input.current?.click()}
        >
          <UploadSimpleIcon aria-hidden="true" className="size-4" />
          {hasLogo ? t("replaceLogo") : t("uploadLogo")}
        </Button>
        {hasLogo && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || pending !== null}
            loading={pending === "remove"}
            onClick={onRemove}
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
      <input
        ref={input}
        type="file"
        accept={LOGO_ACCEPT}
        className="hidden"
        aria-label={dark ? t("uploadDarkLogo") : t("uploadLogo")}
        onChange={selectFile}
      />
    </fieldset>
  );
}
