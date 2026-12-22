import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetModal } from "@/components/app-sheet";
import { GlassView } from "@/components/glass-view";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { ActionButton, LegacyHeaderIconButton } from "@/components/native-ui";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { CONTROL_INSET, colors, ROW_MIN_HEIGHT, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

const TITLE_BAND = space.xxxl * 2;

export interface SheetConfirm {
  label: string;
  busy?: boolean;
  onPress: () => void;
}

export function TitledGlassSheet({
  title,
  onClose,
  confirm,
  fullHeight = false,
  children,
}: {
  title: string;
  onClose: () => void;
  confirm?: SheetConfirm;
  /** Opens to the top, with no half-height stop. */
  fullHeight?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const confirmBottom = Math.max(space.lg, insets.bottom);
  const content = (
    <>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: space.xxl,
          padding: space.xl,
          paddingBottom: confirm ? confirmBottom + ROW_MIN_HEIGHT + space.xl : space.xl,
          paddingTop: TITLE_BAND,
        }}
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
      {confirm ? (
        <View
          style={{ bottom: confirmBottom, left: space.xl, position: "absolute", right: space.xl }}
        >
          <ActionButton
            variant="filled"
            label={confirm.label}
            busy={confirm.busy}
            onPress={confirm.onPress}
          />
        </View>
      ) : null}
    </>
  );
  // Android has no native formSheet detents: the sheet rests at half height and drags to full.
  if (process.env.EXPO_OS === "android") {
    return (
      <SheetModal animationType="slide" onRequestClose={onClose} resizable={!fullHeight} visible>
        <View style={{ backgroundColor: colors.background, flex: 1 }}>{content}</View>
      </SheetModal>
    );
  }
  return (
    <NativeFormSheet
      route="/glass-sheet"
      fullHeight={fullHeight}
      onClose={onClose}
      content={content}
    />
  );
}
