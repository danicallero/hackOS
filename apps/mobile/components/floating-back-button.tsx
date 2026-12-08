import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassView } from "@/components/glass-view";
import { LegacyHeaderIconButton } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { CONTROL_INSET, radius } from "@/theme";

/**
 * The back control pinned to a hero screen's top-left corner: the same 44pt
 * liquid-glass circle as the native bar's, drawn in the screen itself so it rides along with the screen while a zoom transition slides.
 */
/** Centered in the native bar (same line as a native back item), so the bar's blur ends below it. */
export function FloatingBackButton({
  onPress,
  inset = 0,
}: {
  onPress: () => void;
  /** The system's side column when the screen spans under it. */
  inset?: number;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{ left: CONTROL_INSET + inset, position: "absolute", top: insets.top, zIndex: 10 }}
    >
      <GlassView
        colorScheme="auto"
        glassEffectStyle="regular"
        isInteractive
        style={{ borderRadius: radius.full, height: 44, width: 44 }}
      >
        <LegacyHeaderIconButton
          accessibilityLabel={t("back")}
          icon="chevron.left"
          onPress={onPress}
        />
      </GlassView>
    </View>
  );
}
