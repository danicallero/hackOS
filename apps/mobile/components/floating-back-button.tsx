import { View } from "react-native";
import { GlassView } from "@/components/glass-view";
import { LegacyHeaderIconButton } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { useBarTop } from "@/lib/vertical-bar-edge";
import { CONTROL_INSET, radius } from "@/theme";
import { zIndex } from "@/theme/tokens";

/**
 * The back control pinned to a hero screen's top-left corner: the same 44pt
 * liquid-glass circle as the native bar's, drawn in the screen itself so it rides along with the screen while a zoom transition slides.
 */
/** Centered in the native bar (same line as a native back item), so the bar's blur ends below it. */
export function FloatingBackButton({ onPress }: { onPress: () => void }) {
  const { t } = useLocale();
  const top = useBarTop();
  return (
    <View style={{ left: CONTROL_INSET, position: "absolute", top, zIndex: zIndex.control }}>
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
