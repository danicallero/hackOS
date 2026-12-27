import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { StyleSheet, Text, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { SkeletonGroup, SkeletonSection } from "@/components/skeleton";
import { ErrorNotice, OfflineNotice } from "@/components/status-notice";
import { ApiError } from "@/lib/api";
import { apiErrorCopy } from "@/lib/api-error-reason";
import { useLocale } from "@/lib/i18n";
import { isOfflineError, isTransientError } from "@/lib/offline-error";

function errorKey(error: Error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "requestSessionExpired" as const;
    if (error.status === 404) return "requestUnavailable" as const;
    if (error.status >= 500) return "requestServerError" as const;
  }
  return "requestError" as const;
}

export function RequestFeedback({
  error,
  loading = false,
  compact = false,
  onRetry,
  message,
}: {
  error?: Error | null;
  loading?: boolean;
  compact?: boolean;
  /** Shown only when trying again can help (R038). */
  onRetry?: () => void;
  /** What did not load, said instead of a server fault that names nothing. */
  message?: string;
}) {
  const { t } = useLocale();
  const ink = useInk();
  if (loading && !compact) {
    return (
      <SkeletonGroup>
        <SkeletonSection rows={3} />
        <SkeletonSection title rows={2} />
      </SkeletonGroup>
    );
  }

  if (loading) {
    return (
      <View
        accessibilityLiveRegion="polite"
        accessibilityLabel={t("loading")}
        accessibilityRole="progressbar"
        style={styles.container}
      >
        <AppActivityIndicator color={ink.action} />
        <Text selectable style={[styles.message, { color: ink.secondaryLabel }]}>
          {t("loading")}
        </Text>
      </View>
    );
  }

  if (!error) return null;
  const retry = isTransientError(error) ? onRetry : undefined;

  // #1367: the device is online but the server did not answer in time.
  if (error instanceof RequestTimeoutError) {
    return <ErrorNotice message={t("apiError_client_read_timeout")} onRetry={retry} />;
  }

  // No status means the device is offline, not the server.
  if (isOfflineError(error)) return <OfflineNotice onReconnect={retry} />;

  return (
    <ErrorNotice
      message={
        (error instanceof ApiError
          ? ((error.status >= 500 ? message : null) ??
            apiErrorCopy(error, t) ??
            (error.status === 404 ? message : null))
          : message) ?? t(errorKey(error))
      }
      onRetry={retry}
    />
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", gap: 10, padding: 16 },
  message: { textAlign: "center" },
});
