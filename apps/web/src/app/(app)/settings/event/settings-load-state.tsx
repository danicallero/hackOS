"use client";

import { LoadFailure } from "@/components/common/load-failure";
import { SkeletonRegion } from "@/components/common/skeletons";
import { type MessageKey, useLocale } from "@/lib/i18n";

export function SettingsLoadState({
  error,
  errorKey,
  onRetry,
  children,
}: {
  error: unknown;
  errorKey: MessageKey;
  onRetry: () => Promise<unknown>;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  if (error) {
    return <LoadFailure title={t(errorKey)} error={error} onRetry={onRetry} />;
  }
  return <SkeletonRegion>{children}</SkeletonRegion>;
}
