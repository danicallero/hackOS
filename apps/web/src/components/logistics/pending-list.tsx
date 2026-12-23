import { LoadFailure } from "@/components/common/load-failure";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { type MessageKey, useLocale } from "@/lib/i18n";

/** Retry is offered only where it can help. */
export function PendingList({
  error,
  fallback,
  onRetry,
}: {
  error: unknown;
  fallback: MessageKey;
  onRetry: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  if (!error)
    return (
      <SkeletonRegion>
        <SkeletonRows rows={5} compact />
      </SkeletonRegion>
    );
  return <LoadFailure title={t(fallback)} error={error} onRetry={() => onRetry()} />;
}
