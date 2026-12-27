import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetGround, SheetModal, useOnSheetSurface, useSheetScroll } from "@/components/app-sheet";
import { ErrorToastHost } from "@/components/error-toast-host";
import { InkContext, PAGE_INK, useInk } from "@/components/form-ink";
import { GlassBackdrop, GlassBackdropContent, useGlassBackdrop } from "@/components/glass-backdrop";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { DrawnHeaderActions, type HeaderButton } from "@/components/header-actions";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { SortableScrollLock } from "@/components/sortable-list";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { confirmDiscard } from "@/lib/discard-guard";
import { useLocale } from "@/lib/i18n";
import { CONTROL_INSET, colors, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { useScreenGutter } from "@/theme/layout";
import { zIndex } from "@/theme/tokens";

const CONTROL_SIZE = 44;
const BAR_TOP = space.lg;
/** Where a sheet's content starts, clear of its bar. */
export const SHEET_BAR_HEIGHT = BAR_TOP + CONTROL_SIZE + space.md;

export interface SheetBarProps {
  title: string;
  onClose: () => void;
  /** `cancel` when closing drops what was typed. */
  closes?: "close" | "cancel";
  closeDisabled?: boolean;
  /** Choices already apply as they are made, so the check is the way out. */
  done?: boolean;
  action?: HeaderButton;
}

/**
 * The one header of a sheet: close on the left, title in the middle, action on the right. The
 * sheet's frame already stands beside the system's side column, so the bar adds no side inset of
 * its own: the action would move in over the title (H55, #1917).
 */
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
  // Over glass the tint is translucent, so the band blurs what scrolls under it instead.
  const live = useGlassBackdrop() !== null;
  const tint = isRealLiquidGlassAvailable() || live ? undefined : ink.sheetTint;
  const close = {
    icon: "xmark",
    label: t(closes),
    disabled: closeDisabled,
    onPress: onClose,
  } as const;
  const check = {
    icon: "checkmark",
    label: t("close"),
    prominent: true,
    onPress: onClose,
  } as const;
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
          testID="sheet-title"
          accessibilityRole="header"
          maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
          numberOfLines={2}
          style={{ ...type.headline, color: ink.label, textAlign: "center" }}
        >
          {title}
        </Text>
      </View>
      <View
        testID="sheet-buttons"
        pointerEvents="box-none"
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          left: CONTROL_INSET,
          position: "absolute",
          right: CONTROL_INSET,
          top: BAR_TOP,
          zIndex: zIndex.bandControl,
        }}
      >
        <DrawnHeaderActions actions={[!done && close]} />
        <DrawnHeaderActions actions={[done ? check : action]} />
      </View>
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
  ...bar
}: SheetBarProps & {
  children: ReactNode;
  /** Pinned over the bottom of the content, which stops `footerHeight` above it. */
  footer?: ReactNode;
  footerHeight?: number;
}) {
  const insets = useSafeAreaInsets();
  const sheetScroll = useSheetScroll();
  const [dragging, setDragging] = useState(false);
  const painted = useOnSheetSurface();
  const tint = useInk().sheetTint;
  const gutter = useScreenGutter();
  return (
    <GlassBackdrop>
      <GlassBackdropContent>
        <SheetGround />
        <KeyboardScrollView
          {...sheetScroll}
          alwaysBounceVertical
          scrollEnabled={!dragging}
          contentContainerStyle={{
            gap: space.xxl,
            paddingHorizontal: gutter,
            paddingBottom: footerHeight + Math.max(space.xxxl, insets.bottom + space.lg),
            paddingTop: SHEET_BAR_HEIGHT + space.xs,
          }}
          contentInsetAdjustmentBehavior="never"
          style={{ backgroundColor: painted ? undefined : tint, flex: 1 }}
        >
          <SortableScrollLock.Provider value={setDragging}>{children}</SortableScrollLock.Provider>
        </KeyboardScrollView>
      </GlassBackdropContent>
      <View collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <SheetBar {...bar} />
        {footer}
        {/* A route sheet covers the root host, so a failed action reports here. */}
        <ErrorToastHost top={SHEET_BAR_HEIGHT} />
      </View>
    </GlassBackdrop>
  );
}

/** A sheet that belongs to the page that opened it, with no route of its own. */
export function ModalSheet({
  visible = true,
  dirty = false,
  resizable,
  fixed = false,
  children,
  testID,
  ...bar
}: SheetBarProps & {
  visible?: boolean;
  /** It holds input that closing would lose. */
  dirty?: boolean;
  resizable?: boolean;
  /** The content fills the sheet and scrolls by itself, as a document does. */
  fixed?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const pageInk = useInk();
  const tint = pageInk.sheetTint;
  const { t } = useLocale();
  const onClose = dirty ? () => confirmDiscard(t, bar.onClose) : bar.onClose;
  const shown = { ...bar, onClose };
  return (
    <SheetModal
      animationType="slide"
      glass
      // iOS asks to close instead of letting the swipe through (`modalInPresentation`).
      allowSwipeDismissal={!dirty && !bar.closeDisabled}
      onRequestClose={bar.closeDisabled ? undefined : onClose}
      resizable={resizable}
      tint={tint}
      visible={visible}
    >
      {/* A sheet with no tint is neutral, whatever the page behind it is painted with. */}
      <InkContext.Provider value={tint ? pageInk : PAGE_INK}>
        <AdaptiveFrame
          background={
            process.env.EXPO_OS === "android" ? "transparent" : (tint ?? colors.background)
          }
          fill={fixed}
        >
          {fixed ? <SheetGround /> : null}
          {fixed ? (
            <View testID={testID} style={{ flex: 1, paddingTop: SHEET_BAR_HEIGHT }}>
              {children}
            </View>
          ) : (
            <SheetScaffold {...shown}>{children}</SheetScaffold>
          )}
          {fixed ? <SheetBar {...shown} /> : null}
        </AdaptiveFrame>
      </InkContext.Provider>
    </SheetModal>
  );
}
