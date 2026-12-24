import { useRouter } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { EmptyState } from "@/components/native-ui";
import type { SymbolViewProps } from "@/components/symbol";
import type { EmptyArtKind } from "@/lib/brand-artwork";
import { useLocale } from "@/lib/i18n";

/**
 * A whole screen with nothing to show (not found, no access, failed to load):
 * centred, with a labelled way out so it never depends on the header (H55).
 */
export function ScreenState({
  icon,
  art = "lost",
  title,
  description,
}: {
  icon: SymbolViewProps["name"];
  art?: EmptyArtKind;
  title: string;
  description?: string;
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
        art={art}
        fill={false}
        title={title}
        description={description}
        action={{
          label: canGoBack ? t("back") : t("goHome"),
          onPress: () => (canGoBack ? router.back() : router.replace("/")),
        }}
      />
    </View>
  );
}
