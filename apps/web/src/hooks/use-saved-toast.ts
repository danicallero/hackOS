"use client";

import { useCallback } from "react";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

let latestSingle: string | undefined;

/**
 * docs/design/ui-standard.md §4: confirms a value saved in place and offers its Undo. `single` replaces
 * the previous confirmation, so filling a table cell by cell never stacks them.
 */
export function useSavedToast({ single = false }: { single?: boolean } = {}) {
  const { t } = useLocale();
  return useCallback(
    (label: string, restore?: () => Promise<unknown>) => {
      if (single && latestSingle) toast.dismiss(latestSingle);
      const id = toast.success(t("propertySaved", { field: label }), {
        compactTitle: label,
        undo: restore
          ? () => {
              restore().catch((err) =>
                toast.error(apiErrorText(err, t, t("actionFailedGeneric")), label),
              );
            }
          : undefined,
      });
      if (single) latestSingle = id;
    },
    [single, t],
  );
}
