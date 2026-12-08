import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, useColorScheme, View } from "react-native";
import { ActionButton, InfoRow, ROW_ICON_INSET, Section, Separator } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { alert } from "@/lib/alert";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import {
  clearAllCaches,
  formatBytes,
  getStorageUsage,
  type StorageUsage,
} from "@/lib/storage-usage";
import { isOperator } from "@/lib/tabs";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { useParticipantLayout } from "@/theme/layout-participant";

/** Device-storage controls. Staff metrics live on the separate Statistics page. */
export default function StorageScreen() {
  const readable = useParticipantLayout("form");
  useColorScheme();
  const { t } = useLocale();
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const scrollRef = useRef<ScrollView>(null);
  const { me, loading, error, refetch } = useMeContext();
  const [storageUsage, setStorageUsage] = useState<StorageUsage | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [storageError, setStorageError] = useState<Error | null>(null);

  const trueTop = useTrueTopScroll(scrollRef);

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

  if (loading && !me) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <RequestFeedback loading />
      </View>
    );
  }
  if (!me) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 16 }}>
        <RequestFeedback error={error} onRetry={() => void refetch()} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      {...trueTop.scrollProps}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        gap: 20,
        paddingVertical: 16,
        ...readable.content,
        paddingBottom: Math.max(32, tabBarBottomInset + 16),
      }}
    >
      {usageLoading && !storageUsage ? <RequestFeedback loading /> : null}
      {usageError ? (
        <RequestFeedback
          error={usageError}
          onRetry={() => void loadStorageUsage()}
          retrying={usageLoading}
        />
      ) : null}
      {storageError ? (
        <RequestFeedback
          error={storageError}
          message={t("storageClearError")}
          onRetry={confirmClearCache}
          retrying={clearingCache}
        />
      ) : null}

      <Section title={t("storageDataTitle")} footer={t("storageFooter")}>
        <InfoRow
          label={t("storageOfflineData")}
          value={storageUsage ? formatBytes(storageUsage.offlineDataBytes) : "—"}
          icon="arrow.down.circle"
        />
        <Separator inset={ROW_ICON_INSET} />
        <InfoRow
          label={t("storageDownloadedFiles")}
          value={storageUsage ? formatBytes(storageUsage.downloadedFilesBytes) : "—"}
          icon="doc"
        />
        <Separator inset={ROW_ICON_INSET} />
        <InfoRow
          label={t("storageTotal")}
          value={storageUsage ? formatBytes(storageUsage.totalBytes) : "—"}
          icon="internaldrive.fill"
        />
        <Separator />
        <ActionButton
          label={t("storageClearAction")}
          icon="trash"
          destructive
          busy={clearingCache}
          onPress={confirmClearCache}
        />
      </Section>
    </ScrollView>
  );
}
