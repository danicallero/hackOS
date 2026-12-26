import { View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useLocale } from "@/lib/i18n";
import { space } from "@/theme";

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
    return <RequestFeedback error={error} onRetry={onRetry} />;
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
