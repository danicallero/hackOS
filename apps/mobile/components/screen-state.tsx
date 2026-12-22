import { useRouter } from "expo-router";
import type { SymbolViewProps } from "expo-symbols";
import { useWindowDimensions, View } from "react-native";
import { ActionButton, EmptyState } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";

/**
 * A whole screen with nothing to show (not found, no access, failed to load):
 * centred, with a labelled way out so it never depends on the header (H55).
 */
export function ScreenState({
  icon,
  title,
  description,
  onRetry,
}: {
  icon: SymbolViewProps["name"];
  title: string;
  description?: string;
  /** Only when trying again can change the outcome. */
  onRetry?: () => void;
}) {
  const { t } = useLocale();
  // Inside a ScrollView `flex` has nothing to fill, so the height comes from the window.
  const { height } = useWindowDimensions();
  const router = useRouter();
  const canGoBack = router.canGoBack();
  return (
    <View style={{ flexGrow: 1, justifyContent: "center", minHeight: height * 0.7 }}>
      <EmptyState
        icon={icon}
        title={title}
        description={description}
        action={
          <View style={{ alignItems: "center", gap: 8, paddingTop: 12 }}>
            {onRetry ? (
              <ActionButton label={t("retry")} onPress={onRetry} variant="filled" />
            ) : null}
            <ActionButton
              label={canGoBack ? t("back") : t("goHome")}
              onPress={() => (canGoBack ? router.back() : router.replace("/"))}
              variant={onRetry ? "outlined" : "filled"}
            />
          </View>
        }
      />
    </View>
  );
}
