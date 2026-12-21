import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ActionButton, InfoRow, Section, Separator } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { WashPage } from "@/components/wash-page";
import { alert } from "@/lib/alert";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import {
  clearAllCaches,
  formatBytes,
  getStorageUsage,
  type StorageUsage,
} from "@/lib/storage-usage";
import { isOperator } from "@/lib/tabs";

export default function StorageScreen() {
  const { t } = useLocale();
  const { me, loading, error, refetch } = useMeContext();
  const [storageUsage, setStorageUsage] = useState<StorageUsage | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [storageError, setStorageError] = useState<Error | null>(null);

  const operator = isOperator(me?.capabilities ?? []);

  const [usageError, setUsageError] = useState<Error | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const loadStorageUsage = useCallback(async () => {
    setUsageLoading(true);
    try {
      setStorageUsage(await getStorageUsage());
      setUsageError(null);
    } catch (cause) {
      setUsageError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      setUsageLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStorageUsage();
  }, [loadStorageUsage]);

  async function clearCache() {
    if (clearingCache) return;
    setClearingCache(true);
    setStorageError(null);
    try {
      await clearAllCaches(operator);
      await loadStorageUsage();
    } catch (cause) {
      setStorageError(cause instanceof Error ? cause : new Error(t("storageClearError")));
    } finally {
      setClearingCache(false);
    }
  }

  function confirmClearCache() {
    alert(t("storageClearConfirmTitle"), t("storageClearConfirmBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("storageClearAction"), style: "destructive", onPress: () => void clearCache() },
    ]);
  }

  const page = (children: ReactNode) => (
    <WashPage wash="games" symbol="internaldrive.fill" title={t("storageTitle")}>
      {children}
    </WashPage>
  );
  if (loading && !me) return page(<RequestFeedback loading />);
  if (!me) return page(<RequestFeedback error={error} onRetry={() => void refetch()} />);

  return page(
    <>
      {usageLoading && !storageUsage ? <RequestFeedback loading /> : null}
      {usageError ? (
        <RequestFeedback error={usageError} onRetry={() => void loadStorageUsage()} />
      ) : null}
      {storageError ? (
        <RequestFeedback
          error={storageError}
          message={t("storageClearError")}
          onRetry={confirmClearCache}
        />
      ) : null}

      <Section title={t("storageDataTitle")} footer={t("storageFooter")}>
        <InfoRow
          label={t("storageOfflineData")}
          value={storageUsage ? formatBytes(storageUsage.offlineDataBytes) : ""}
          loading={!storageUsage}
        />
        <Separator />
        <InfoRow
          label={t("storageDownloadedFiles")}
          value={storageUsage ? formatBytes(storageUsage.downloadedFilesBytes) : ""}
          loading={!storageUsage}
        />
        <Separator />
        <InfoRow
          label={t("storageTotal")}
          value={storageUsage ? formatBytes(storageUsage.totalBytes) : ""}
          loading={!storageUsage}
        />
        <Separator />
        <ActionButton
          label={t("storageClearAction")}
          destructive
          busy={clearingCache}
          onPress={confirmClearCache}
        />
      </Section>
    </>,
  );
}
