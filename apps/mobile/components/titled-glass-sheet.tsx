import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { SheetModal } from "@/components/app-sheet";
import { GlassView } from "@/components/glass-view";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { LegacyHeaderIconButton } from "@/components/native-ui";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { CONTROL_INSET, colors, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

const TITLE_BAND = space.xxxl * 2;

/**
 * A two-stop glass sheet whose title stays over content blurring beneath it, with Close on the
 * leading edge (Apple HIG, Sheets).
 */
export function TitledGlassSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const content = (
    <>
      <ScrollView
        contentContainerStyle={{ gap: space.xxl, padding: space.xl, paddingTop: TITLE_BAND }}
        contentInsetAdjustmentBehavior="never"
        style={{ flex: 1 }}
      >
        {children}
      </ScrollView>
      <TopEdgeBlur height={TITLE_BAND + space.lg} />
      <Text
        accessibilityRole="header"
        style={[
          type.headline,
          {
            color: colors.label,
            left: 0,
            position: "absolute",
            right: 0,
            textAlign: "center",
            top: space.xxl,
            zIndex: zIndex.bandContent,
          },
        ]}
      >
        {title}
      </Text>
      <View
        style={{
          left: CONTROL_INSET,
          position: "absolute",
          top: CONTROL_INSET - space.xxs,
          zIndex: zIndex.bandControl,
        }}
      >
        <GlassView
          colorScheme="auto"
          glassEffectStyle="regular"
          isInteractive
          style={{ borderRadius: radius.full, height: 44, width: 44 }}
        >
          <LegacyHeaderIconButton accessibilityLabel={t("close")} icon="xmark" onPress={onClose} />
        </GlassView>
      </View>
    </>
  );
  // Android has no native formSheet detents: the sheet rests at half height and drags to full.
  if (process.env.EXPO_OS === "android") {
    return (
      <SheetModal animationType="slide" onRequestClose={onClose} resizable visible>
        <View style={{ backgroundColor: colors.background, flex: 1 }}>{content}</View>
      </SheetModal>
    );
  }
  return <NativeFormSheet route="/glass-sheet" onClose={onClose} content={content} />;
}
