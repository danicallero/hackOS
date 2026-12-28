import { type ReactNode, type Ref, useCallback, useContext, useState } from "react";
import { type ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetGrabberDrawnContext } from "@/components/app-sheet";
import { ErrorToastHost } from "@/components/error-toast-host";
import { BACKDROP_INK, HeaderBackdropContext, type Ink, InkContext } from "@/components/form-ink";
import { GlassBackdrop, GlassBackdropContent } from "@/components/glass-backdrop";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { SheetDismissContext, useSheetDismiss } from "@/components/native-form-sheet";
import { ActionButton, FloatingGlassButton } from "@/components/native-ui";
import { CardDragArea, RisingCard } from "@/components/rising-card";
import { SortableScrollLock } from "@/components/sortable-list";
import { DarkPageBars } from "@/components/system-bars";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { CONTROL_INSET, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { type ContentKind, useParticipantLayout } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

/** Height below the card's top inset that the title bar and its fade cover; rows rest under it. */
export const IMMERSIVE_HEADER_BAND = 72;

/**
 * The grabber and the title share the axis of the area the system's side column leaves, so the
 * grabber is not centred on the whole window while the title sits off to one side.
 */
export function immersiveHeaderFrame(
  side: { left: number; right: number },
  titleClearance = TITLE_CONTROL_CLEARANCE,
) {
  return {
    band: { left: side.left, right: side.right },
    title: { left: titleClearance, right: titleClearance },
  };
}

const TITLE_CONTROL_CLEARANCE = 72;

/**
 * The band takes its own touches, so dragging it pulls the card down however far the form has
 * scrolled.
 */
export function ImmersiveHeader({
  ink,
  title,
  titleClearance,
  top,
}: {
  ink: Ink;
  title: string;
  /** Kept free at both ends, so the title stays centred beside a wide control. */
  titleClearance?: number;
  top: number;
}) {
  const side = useSideInsets();
  const band = top + IMMERSIVE_HEADER_BAND;
  const backdrop = useContext(HeaderBackdropContext);
  const grabberDrawn = useContext(SheetGrabberDrawnContext);
  const frame = immersiveHeaderFrame(side, titleClearance);
  const crowded = (titleClearance ?? 0) > TITLE_CONTROL_CLEARANCE;
  return (
    <>
      <DarkPageBars />
      <TopEdgeBlur
        dark
        firm
        strong={backdrop != null}
        painted={backdrop != null}
        height={band}
        backdrop={backdrop}
      />
      <CardDragArea>
        <View
          collapsable={false}
          style={{
            height: top + 44,
            position: "absolute",
            top: 0,
            zIndex: zIndex.bandContent,
            ...frame.band,
          }}
        >
          {!grabberDrawn ? (
            <View
              style={{
                alignSelf: "center",
                backgroundColor: ink.tertiaryLabel,
                borderRadius: radius.full,
                height: 5,
                position: "absolute",
                top: top - 12,
                width: 40,
              }}
            />
          ) : null}
          <View
            style={{
              height: 44,
              justifyContent: "center",
              left: frame.title.left,
              position: "absolute",
              right: frame.title.right,
              top,
            }}
          >
            {/* Beside a second control a narrow phone breaks the title in two lines. It keeps its
                size there, as a native bar's title does. */}
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={crowded ? 1 : CHROME_MAX_FONT_SIZE_MULTIPLIER}
              numberOfLines={crowded ? 2 : 1}
              style={{ ...type.headline, color: ink.label, textAlign: "center" }}
            >
              {title}
            </Text>
          </View>
        </View>
      </CardDragArea>
    </>
  );
}

/** Gap between the header's controls and a notice floating under them. */
const NOTICE_GAP = 12;

/** A word at the header's trailing end, for what no symbol says by itself (H55). */
export interface FormCardAction {
  label: string;
  onPress: () => void;
}

/** H50, H55, H59. Host it in a `RisingFormCard` route or push it through `/form-screen`. */
export function FormCard({
  action,
  ambient,
  headerBackdrop = ambient,
  children,
  closeDisabled = false,
  contentKind = "form",
  contentRoom = 0,
  ink = BACKDROP_INK,
  notice,
  onClose,
  onSave,
  overlay,
  saveDisabled = false,
  saveLabel,
  saving = false,
  scrollRef,
  scrollTestID,
  title,
}: {
  /** Not beside `onSave`, whose checkmark takes the same place. */
  action?: FormCardAction;
  ambient: ReactNode;
  /** What the header's blur shows through, when it differs from `ambient`. */
  headerBackdrop?: ReactNode;
  children: ReactNode;
  closeDisabled?: boolean;
  contentKind?: ContentKind;
  contentRoom?: number;
  ink?: Ink;
  notice?: (top: number) => ReactNode;
  onClose: () => void;
  /** Without it the form saves itself: there is no checkmark, and the X only closes. */
  onSave?: () => void;
  overlay?: ReactNode;
  saveDisabled?: boolean;
  saveLabel?: string;
  saving?: boolean;
  scrollRef?: Ref<ScrollView>;
  scrollTestID?: string;
  title: string;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const chromeTop = useCardChromeTop();
  const readable = useParticipantLayout(contentKind, true);
  const dismiss = useSheetDismiss();
  const [dragging, setDragging] = useState(false);
  const [actionWidth, setActionWidth] = useState(0);
  const titleClearance = action
    ? Math.max(TITLE_CONTROL_CLEARANCE, CONTROL_INSET + actionWidth + space.sm)
    : undefined;
  const noticeTop = chromeTop + 44 + NOTICE_GAP;
  return (
    <HeaderBackdropContext.Provider value={headerBackdrop}>
      <GlassBackdrop>
        <View style={{ flex: 1 }}>
          <View style={StyleSheet.absoluteFill}>
            <GlassBackdropContent>
              {ambient}
              <KeyboardScrollView
                alwaysBounceVertical
                contentContainerStyle={{
                  ...readable.content,
                  gap: space.xxl,
                  paddingBottom: Math.max(32, insets.bottom + 16) + contentRoom,
                  paddingLeft: readable.gutter + side.left,
                  paddingRight: readable.gutter + side.right,
                  paddingTop: chromeTop + IMMERSIVE_HEADER_BAND,
                }}
                contentInsetAdjustmentBehavior="never"
                ref={scrollRef}
                scrollEnabled={!dragging}
                style={{ flex: 1 }}
                testID={scrollTestID}
              >
                <SortableScrollLock.Provider value={setDragging}>
                  <InkContext.Provider value={ink}>{children}</InkContext.Provider>
                </SortableScrollLock.Provider>
              </KeyboardScrollView>
            </GlassBackdropContent>
            {overlay}
            <ImmersiveHeader
              ink={ink}
              title={title}
              titleClearance={titleClearance}
              top={chromeTop}
            />
            <InkContext.Provider value={ink}>
              <FloatingGlassButton
                accessibilityLabel={t(onSave ? "cancel" : "close")}
                disabled={closeDisabled}
                icon="xmark"
                onPress={dismiss ?? onClose}
                side="left"
                top={chromeTop}
              />
              {action ? (
                <View
                  onLayout={({ nativeEvent }) => setActionWidth(nativeEvent.layout.width)}
                  style={{
                    position: "absolute",
                    right: CONTROL_INSET + side.right,
                    top: chromeTop,
                    zIndex: zIndex.viewerControl,
                  }}
                >
                  <ActionButton
                    glass
                    label={action.label}
                    maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                    onPress={action.onPress}
                    size="compact"
                    variant="quiet"
                  />
                </View>
              ) : null}
              {onSave ? (
                <FloatingGlassButton
                  accessibilityLabel={saveLabel ?? t("save")}
                  accessibilityState={{ busy: saving }}
                  disabled={saveDisabled}
                  icon="checkmark"
                  prominent
                  onPress={onSave}
                  side="right"
                  top={chromeTop}
                />
              ) : null}
            </InkContext.Provider>
            {notice?.(noticeTop)}
            <ErrorToastHost top={noticeTop} />
          </View>
        </View>
      </GlassBackdrop>
    </HeaderBackdropContext.Provider>
  );
}

/**
 * A route that is a `FormCard` of its own (registered as a `transparentModal` with no animation):
 * the card rises over the page that opened it and the X or a drag slides it away before the route
 * pops. With unsaved input, closing goes straight to the route's discard confirmation instead.
 */
export function RisingFormCard({
  children,
  dirty = false,
  onClosed,
}: {
  children: ReactNode;
  dirty?: boolean;
  onClosed: () => void;
}) {
  const [closing, setClosing] = useState(false);
  const dismiss = useCallback(() => (dirty ? onClosed() : setClosing(true)), [dirty, onClosed]);
  return (
    <RisingCard closing={closing} onClosed={onClosed} onDismiss={dismiss}>
      <SheetDismissContext.Provider value={dismiss}>{children}</SheetDismissContext.Provider>
    </RisingCard>
  );
}
