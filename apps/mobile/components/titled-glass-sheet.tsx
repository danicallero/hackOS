import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetModal } from "@/components/app-sheet";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { ActionButton } from "@/components/native-ui";
import { SheetScaffold } from "@/components/sheet-scaffold";
import { NoticeSurface } from "@/components/status-notice";
import { confirmDiscard } from "@/lib/discard-guard";
import { useLocale } from "@/lib/i18n";
import { ROW_MIN_HEIGHT, space } from "@/theme";

export interface SheetConfirm {
  label: string;
  busy?: boolean;
  onPress: () => void;
  /** The way out without it, under the main button. */
  secondary?: { label: string; onPress: () => void };
}

export function TitledGlassSheet({
  title,
  onClose,
  confirm,
  closes,
  fullHeight = false,
  dirty = false,
  tint,
  children,
}: {
  title: string;
  onClose: () => void;
  confirm?: SheetConfirm;
  /** `cancel` when closing drops what was typed. */
  closes?: "close" | "cancel";
  /** Opens to the top, with no half-height stop. */
  fullHeight?: boolean;
  /** It holds input that closing would lose. */
  dirty?: boolean;
  /** The colour of the form that opens it. A picker opened from the sheet takes the same. */
  tint?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const close = dirty ? () => confirmDiscard(t, onClose) : onClose;
  // Measured: with large text a label takes two lines.
  const [footerHeight, setFooterHeight] = useState(ROW_MIN_HEIGHT);
  const content = (
    <InkContext.Provider value={tint ? { ...BACKDROP_INK, sheetTint: tint } : PAGE_INK}>
      <SheetScaffold
        title={title}
        closes={closes}
        onClose={close}
        footerHeight={confirm ? footerHeight : 0}
        footer={
          confirm ? (
            <View
              onLayout={({ nativeEvent }) => setFooterHeight(nativeEvent.layout.height)}
              style={{
                bottom: Math.max(space.lg, insets.bottom),
                gap: space.sm,
                left: space.lg,
                position: "absolute",
                right: space.lg,
              }}
            >
              <ActionButton
                variant="filled"
                label={confirm.label}
                busy={confirm.busy}
                onPress={confirm.onPress}
              />
              {confirm.secondary ? (
                <ActionButton
                  glass
                  label={confirm.secondary.label}
                  disabled={confirm.busy}
                  onPress={confirm.secondary.onPress}
                />
              ) : null}
            </View>
          ) : null
        }
      >
        <NoticeSurface>{children}</NoticeSurface>
      </SheetScaffold>
    </InkContext.Provider>
  );
  // Android has no native formSheet detents: the sheet rests at half height and drags to full.
  if (process.env.EXPO_OS === "android") {
    return (
      <SheetModal
        animationType="slide"
        glass
        onRequestClose={close}
        resizable={!fullHeight}
        tint={tint}
        visible
      >
        <GestureHandlerRootView style={{ flex: 1 }}>{content}</GestureHandlerRootView>
      </SheetModal>
    );
  }
  return (
    <NativeFormSheet
      route="/glass-sheet"
      fullHeight={fullHeight}
      dirty={dirty}
      onClose={onClose}
      content={content}
    />
  );
}
