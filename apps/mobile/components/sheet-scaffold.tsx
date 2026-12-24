import { type ReactNode, useState } from "react";
import { type ColorValue, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetModal, useSheetScroll } from "@/components/app-sheet";
import { InkContext, PAGE_INK, useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { FloatingGlassButton } from "@/components/native-ui";
import { SortableScrollLock } from "@/components/sortable-list";
import type { SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { CONTROL_INSET, colors, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { zIndex } from "@/theme/tokens";

const CONTROL_SIZE = 44;
const BAR_TOP = space.lg;
/** Where a sheet's content starts, clear of its bar. */
export const SHEET_BAR_HEIGHT = BAR_TOP + CONTROL_SIZE + space.md;

export interface SheetAction {
  icon: SymbolViewProps["name"];
  label: string;
  tintColor?: ColorValue;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export interface SheetBarProps {
  title: string;
  onClose: () => void;
  /** `cancel` when closing drops what was typed. */
  closes?: "close" | "cancel";
  closeDisabled?: boolean;
  /** Choices already apply as they are made, so the check is the way out. */
  done?: boolean;
  action?: SheetAction;
}

/** The one header of a sheet: close on the left, title in the middle, action on the right. */
export function SheetBar({
  title,
  onClose,
  closes = "close",
  closeDisabled = false,
  done = false,
  action,
}: SheetBarProps) {
  const { t } = useLocale();
  const ink = useInk();
  // Over Liquid Glass the tint is translucent, so the band blurs what scrolls under it instead.
  const tint = isRealLiquidGlassAvailable() ? undefined : ink.sheetTint;
  const trailing = done
    ? { icon: "checkmark" as const, label: t("close"), onPress: onClose }
    : action;
  return (
    <>
      <TopEdgeBlur
        height={SHEET_BAR_HEIGHT + space.md}
        dark={ink.scheme === "dark"}
        painted={tint !== undefined}
        backdrop={tint ? <View style={{ backgroundColor: tint, flex: 1 }} /> : undefined}
      />
      <View
        pointerEvents="none"
        style={{
          height: CONTROL_SIZE,
          justifyContent: "center",
          left: 0,
          paddingHorizontal: CONTROL_INSET + CONTROL_SIZE + space.sm,
          position: "absolute",
          right: 0,
          top: BAR_TOP,
          zIndex: zIndex.bandContent,
        }}
      >
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
          numberOfLines={2}
          style={{ ...type.headline, color: ink.label, textAlign: "center" }}
        >
          {title}
        </Text>
      </View>
      {done ? null : (
        <FloatingGlassButton
          top={BAR_TOP}
          side="left"
          icon="xmark"
          colorScheme={ink.scheme}
          tintColor={ink.label}
          accessibilityLabel={t(closes)}
          disabled={closeDisabled}
          onPress={onClose}
        />
      )}
      {trailing ? (
        <FloatingGlassButton
          top={BAR_TOP}
          side="right"
          icon={trailing.icon}
          colorScheme={ink.scheme}
          tintColor={trailing.tintColor ?? ink.label}
          accessibilityLabel={trailing.label}
          accessibilityState={{ busy: trailing.busy ?? false }}
          disabled={trailing.disabled || trailing.busy}
          onPress={trailing.onPress}
        />
      ) : null}
    </>
  );
}

/**
 * iOS's form sheet only sizes a scroll view that is its first native child, with at most one
 * sibling, and draws an empty sheet otherwise: no wrapper, one overlay for what is pinned.
 */
export function SheetScaffold({
  children,
  footer,
  footerHeight = 0,
  gap = space.xxl,
  ...bar
}: SheetBarProps & {
  children: ReactNode;
  /** Pinned over the bottom of the content, which stops `footerHeight` above it. */
  footer?: ReactNode;
  footerHeight?: number;
  gap?: number;
}) {
  const insets = useSafeAreaInsets();
  const sheetScroll = useSheetScroll();
  const [dragging, setDragging] = useState(false);
  const tint = useInk().sheetTint;
  return (
    <>
      <KeyboardScrollView
        {...sheetScroll}
        alwaysBounceVertical
        scrollEnabled={!dragging}
        contentContainerStyle={{
          gap,
          padding: space.lg,
          paddingBottom: footerHeight + Math.max(space.xxxl, insets.bottom + space.lg),
          paddingTop: SHEET_BAR_HEIGHT + space.xs,
        }}
        contentInsetAdjustmentBehavior="never"
        style={{ backgroundColor: tint, flex: 1 }}
      >
        <SortableScrollLock.Provider value={setDragging}>{children}</SortableScrollLock.Provider>
      </KeyboardScrollView>
      <View collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <SheetBar {...bar} />
        {footer}
      </View>
    </>
  );
}

/** A sheet that belongs to the page that opened it, with no route of its own. */
export function ModalSheet({
  visible = true,
  resizable,
  fixed = false,
  children,
  testID,
  gap,
  ...bar
}: SheetBarProps & {
  visible?: boolean;
  resizable?: boolean;
  /** The content fills the sheet and scrolls by itself, as a document does. */
  fixed?: boolean;
  children: ReactNode;
  testID?: string;
  gap?: number;
}) {
  const pageInk = useInk();
  const tint = pageInk.sheetTint;
  return (
    <SheetModal
      animationType="slide"
      onRequestClose={bar.closeDisabled ? undefined : bar.onClose}
      resizable={resizable}
      tint={tint}
      visible={visible}
    >
      {/* A sheet with no tint is neutral, whatever the page behind it is painted with. */}
      <InkContext.Provider value={tint ? pageInk : PAGE_INK}>
        <AdaptiveFrame background={tint ?? colors.background} fill={fixed}>
          {fixed ? (
            <View testID={testID} style={{ flex: 1, paddingTop: SHEET_BAR_HEIGHT }}>
              {children}
            </View>
          ) : (
            <SheetScaffold gap={gap} {...bar}>
              {children}
            </SheetScaffold>
          )}
          {fixed ? <SheetBar {...bar} /> : null}
        </AdaptiveFrame>
      </InkContext.Provider>
    </SheetModal>
  );
}
