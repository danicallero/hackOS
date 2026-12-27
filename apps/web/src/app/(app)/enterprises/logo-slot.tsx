"use client";

// H43, H44

import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useId, useRef, useState } from "react";
import type { Control, FieldValues, Path } from "react-hook-form";
import { DisclosureButton, DisclosureRegion } from "@/components/common/disclosure-button";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import { LOGO_ACCEPT, LOGO_CONTENT_TYPES } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export function LogoSlot<T extends FieldValues & { logoUrl: string; logoNegativeUrl: string }>({
  control,
  variant,
  preview,
  hasLogo,
  pending = null,
  disabled = false,
  onFile,
  onRemove,
}: {
  control: Control<T>;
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
  const urlId = useId();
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
      <legend className="mb-2 type-label">{label}</legend>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <Surface
          padding="none"
          className={cn(
            "flex h-28 w-44 shrink-0 items-center justify-center p-(--inset-compact)",
            dark ? "bg-print-dark" : "bg-print",
          )}
        >
          {preview && (
            // biome-ignore lint/performance/noImgElement: stored logos live on arbitrary hosts
            <img src={preview} alt={label} className="max-h-full max-w-full object-contain" />
          )}
        </Surface>
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            variant="outline"
            disabled={disabled || pending !== null}
            loading={pending === "upload"}
            onClick={() => input.current?.click()}
          >
            <UploadSimpleIcon aria-hidden="true" className="size-4" />
            <span className="sr-only">{`${hasLogo ? t("replaceLogo") : t("uploadLogo")}: ${label}`}</span>
            <span aria-hidden="true">{hasLogo ? t("replaceLogo") : t("uploadLogo")}</span>
          </Button>
          {hasLogo && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled || pending !== null}
              loading={pending === "remove"}
              onClick={onRemove}
            >
              {t("logoRemove")}
            </Button>
          )}
          <DisclosureButton open={urlOpen} controls={urlId} onOpenChange={setUrlOpen}>
            {t("logoUseUrl")}
          </DisclosureButton>
        </div>
      </div>
      <FormField
        control={control}
        name={name as Path<T>}
        render={({ field, fieldState }) => (
          <DisclosureRegion id={urlId} open={urlOpen || Boolean(fieldState.error)}>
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
          </DisclosureRegion>
        )}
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
