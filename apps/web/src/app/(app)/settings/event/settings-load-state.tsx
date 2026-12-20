"use client";

import { ContextualError } from "@/components/common/contextual-error";
import { SkeletonRegion } from "@/components/common/skeletons";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";

/** The section's error, or `children` (placeholder rows in the section's own geometry) while it loads. */
export function SettingsLoadState({
  error,
  errorKey,
  onRetry,
  children,
}: {
  error: unknown;
  errorKey: MessageKey;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  if (error) {
    return <ContextualError message={apiErrorText(error, t, t(errorKey))} onRetry={onRetry} />;
  }
  return <SkeletonRegion>{children}</SkeletonRegion>;
}
