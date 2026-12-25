import type { ErrorBoundaryProps } from "expo-router";
import { ScrollView } from "react-native";
import { EmptyState } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { colors } from "@/theme";

/** It replaces the whole app, router included, so it can only offer to draw it again (H55). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useLocale();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ flexGrow: 1 }}
      style={{ backgroundColor: colors.background }}
    >
      <EmptyState
        icon="exclamationmark.triangle"
        art="unplugged"
        title={t("appCrashedTitle")}
        description={__DEV__ ? error.message : undefined}
        action={{ label: t("appCrashedReopen"), onPress: () => void retry() }}
      />
    </ScrollView>
  );
}
