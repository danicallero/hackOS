"use client";

import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { CAMPAIGN_ASSET_ACCEPT } from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";

export function UploadButton({
  variant,
  onFiles,
}: {
  variant?: "outline";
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
        accept={CAMPAIGN_ASSET_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={t("campaignUploadFiles")}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // Choosing the same file again must count as a change.
          event.target.value = "";
        }}
      />
      <Button variant={variant} onClick={() => input.current?.click()}>
        <UploadSimpleIcon aria-hidden="true" />
        {t("campaignUploadFiles")}
      </Button>
    </>
  );
}
