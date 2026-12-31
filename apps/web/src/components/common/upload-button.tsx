"use client";

import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

export function UploadButton({
  variant,
  accept,
  onFiles,
}: {
  variant?: "outline";
  accept: string;
  onFiles: (files: readonly File[]) => void;
}) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-label={t("uploadFiles")}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // Choosing the same file again must count as a change.
          event.target.value = "";
        }}
      />
      <Button type="button" variant={variant} onClick={() => input.current?.click()}>
        <UploadSimpleIcon aria-hidden="true" />
        {t("uploadFiles")}
      </Button>
    </>
  );
}
