import { OfflineNotice } from "@/components/status-notice";

export function StaleDataBanner({ updatedAt }: { updatedAt: string | null }) {
  if (!updatedAt) return null;
  return <OfflineNotice updatedAt={updatedAt} />;
}
