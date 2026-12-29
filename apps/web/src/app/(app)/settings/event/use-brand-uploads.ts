"use client";

import type { BrandPlace } from "@hackos/shared/brand";
import { useEffect, useRef } from "react";
import { useTransfers } from "@/hooks/use-transfers";
import { brandFileRefusal, brandFilesApi } from "@/lib/brand-files";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export interface BrandUpload {
  slot: BrandPlace;
  file: File;
}

export function useBrandUploads(onChanged: () => void) {
  const { t } = useLocale();
  const transfers = useTransfers();
  const uploaded = useRef(0);

  // One message for the whole lot: there can be dozens.
  useEffect(() => {
    if (transfers.busy || uploaded.current === 0) return;
    toast.success(t("brandFilesUploaded", { count: uploaded.current }));
    uploaded.current = 0;
  }, [transfers.busy, t]);

  return {
    transfers,
    start: (uploads: readonly BrandUpload[]) =>
      transfers.start(
        uploads.map(({ slot, file }) => ({
          name: file.name,
          size: file.size,
          run: async (signal, onProgress) => {
            const refusal = brandFileRefusal(slot, file);
            if (refusal) throw refusal;
            try {
              await brandFilesApi.save(slot.key, file, { signal, onProgress });
              uploaded.current += 1;
            } finally {
              // A canceled one can be stored already.
              onChanged();
            }
          },
        })),
      ),
  };
}
