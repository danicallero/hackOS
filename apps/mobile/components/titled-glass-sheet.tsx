import type { ReactNode } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetModal } from "@/components/app-sheet";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { ActionButton } from "@/components/native-ui";
import { SheetScaffold } from "@/components/sheet-scaffold";
import { colors, ROW_MIN_HEIGHT, space } from "@/theme";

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
  fullHeight = false,
  tint,
  children,
}: {
  title: string;
  onClose: () => void;
  confirm?: SheetConfirm;
  /** Opens to the top, with no half-height stop. */
  fullHeight?: boolean;
  /** The colour of the form that opens it. A picker opened from the sheet takes the same. */
  tint?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const content = (
    <InkContext.Provider value={tint ? { ...BACKDROP_INK, sheetTint: tint } : PAGE_INK}>
      <SheetScaffold
        title={title}
        onClose={onClose}
        footerHeight={
          confirm
            ? ROW_MIN_HEIGHT * (confirm.secondary ? 2 : 1) + (confirm.secondary ? space.sm : 0)
            : 0
        }
        footer={
          confirm ? (
            <View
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
                  label={confirm.secondary.label}
                  disabled={confirm.busy}
                  onPress={confirm.secondary.onPress}
                />
              ) : null}
            </View>
          ) : null
        }
      >
        {children}
      </SheetScaffold>
    </InkContext.Provider>
  );
  // Android has no native formSheet detents: the sheet rests at half height and drags to full.
  if (process.env.EXPO_OS === "android") {
    return (
      <SheetModal animationType="slide" onRequestClose={onClose} resizable={!fullHeight} visible>
        <GestureHandlerRootView style={{ backgroundColor: colors.background, flex: 1 }}>
          {content}
        </GestureHandlerRootView>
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
