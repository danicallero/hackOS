"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "@/lib/i18n";
import type { MessageKey } from "@/lib/message-key";
import { showErrorToast } from "@/lib/toast";

/**
 * Reports a read that fails after first paint as a toast, so it never pushes the content down
 * (H72). Its Retry settles in that same toast.
 */
export function useLoadErrorToast(
  error: unknown,
  reload: () => Promise<{ error: unknown }>,
  { failed, loaded }: { failed: MessageKey; loaded: MessageKey },
) {
  const { t } = useLocale();
  const retried = useRef(false);
  useEffect(() => {
    if (!error) return;
    // The toast that ran the retry already shows this failure.
    if (retried.current) {
      retried.current = false;
      return;
    }
    showErrorToast(error, t(failed), {
      retry: {
        loading: t("loading"),
        success: t(loaded),
        run: async () => {
          retried.current = true;
          const result = await reload();
          if (result.error) throw result.error;
          retried.current = false;
        },
      },
    });
  }, [error, reload, failed, loaded, t]);
}
