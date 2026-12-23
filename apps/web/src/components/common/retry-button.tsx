"use client";

import { useState } from "react";
import { AlertAction } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/**
 * The reload returns its promise, or the caller says when it is running: a Retry that shows nothing
 * reads as a dead button.
 */
export type RetryProps =
  | { onRetry?: () => Promise<unknown>; retrying?: boolean }
  | { onRetry?: () => unknown; retrying: boolean };

export function RetryButton({
  onRetry,
  retrying = false,
  variant = "outline",
  inMessage = false,
}: {
  onRetry: () => unknown;
  retrying?: boolean;
  variant?: React.ComponentProps<typeof Button>["variant"];
  /** Beside the text of an `Alert`, where the full size would outweigh the message. */
  inMessage?: boolean;
}) {
  const { t } = useLocale();
  const [running, setRunning] = useState(false);
  async function retry() {
    setRunning(true);
    try {
      await onRetry();
    } finally {
      setRunning(false);
    }
  }
  const state = { loading: retrying || running, onClick: () => void retry() };
  return inMessage ? (
    <AlertAction {...state}>{t("retry")}</AlertAction>
  ) : (
    <Button type="button" variant={variant} {...state}>
      {t("retry")}
    </Button>
  );
}
