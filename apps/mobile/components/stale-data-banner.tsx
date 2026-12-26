import { OfflineNotice } from "@/components/status-notice";

export function StaleDataBanner({
  updatedAt,
  onReconnect,
}: {
  updatedAt: string | null;
  onReconnect?: () => unknown;
}) {
  if (!updatedAt) return null;
  return <OfflineNotice updatedAt={updatedAt} onReconnect={onReconnect} />;
}
