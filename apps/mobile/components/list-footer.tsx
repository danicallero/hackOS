import { View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useLocale } from "@/lib/i18n";
import { isTransientError } from "@/lib/offline-error";
import { space } from "@/theme";

/** The next page of an infinite list: its spinner, or why it failed. */
export function ListFooter({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  if (error) {
    return (
      <RequestFeedback error={error} onRetry={isTransientError(error) ? onRetry : undefined} />
    );
  }
  if (!loading) return null;
  return (
    <View
      accessibilityLabel={t("loading")}
      accessibilityRole="progressbar"
      style={{ alignItems: "center", padding: space.lg }}
    >
      <AppActivityIndicator />
    </View>
  );
}
