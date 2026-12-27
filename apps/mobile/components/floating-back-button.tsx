import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { GlassIconButton } from "@/components/glass-icon-button";
import { useLocale } from "@/lib/i18n";
import { useBarTop } from "@/lib/vertical-bar-edge";
import { CONTROL_INSET } from "@/theme";
import { zIndex } from "@/theme/tokens";

/**
 * Opened with nothing below, as from a link: the native bar has no way back. Kept from the first
 * render, because the bar this hides does not return if a screen appears below later (H8).
 */
export function useOpenedWithNothingBelow(): boolean {
  const router = useRouter();
  const [nothingBelow] = useState(() => !router.canGoBack());
  return nothingBelow;
}

/** Drawn in the screen itself so it rides along while a zoom transition slides. */
/** Centered in the native bar (same line as a native back item), so the bar's blur ends below it. */
export function FloatingBackButton({ onPress }: { onPress: () => void }) {
  const { t } = useLocale();
  const top = useBarTop();
  return (
    <View style={{ left: CONTROL_INSET, position: "absolute", top, zIndex: zIndex.control }}>
      <GlassIconButton accessibilityLabel={t("back")} icon="chevron.left" onPress={onPress} />
    </View>
  );
}
