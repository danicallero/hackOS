import { type ReactNode, type Ref, useCallback, useContext, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetGrabberDrawnContext } from "@/components/app-sheet";
import { ErrorToastHost } from "@/components/error-toast-host";
import { BACKDROP_INK, HeaderBackdropContext, type Ink, InkContext } from "@/components/form-ink";
import { SheetDismissContext, useSheetDismiss } from "@/components/native-form-sheet";
import { FloatingGlassButton } from "@/components/native-ui";
import { CardDragArea, RisingCard } from "@/components/rising-card";
import { SortableScrollLock } from "@/components/sortable-list";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { radius, type } from "@/theme";
import { type ContentKind, useParticipantLayout } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

/** Height below the card's top inset that the title bar and its fade cover; rows rest under it. */
export const IMMERSIVE_HEADER_BAND = 72;

/**
 * The grabber and the title share the axis of the area the system's side column leaves, so the
 * grabber is not centred on the whole window while the title sits off to one side.
 */
export function immersiveHeaderFrame(side: { left: number; right: number }) {
  return {
    band: { left: side.left, right: side.right },
    title: { left: TITLE_CONTROL_CLEARANCE, right: TITLE_CONTROL_CLEARANCE },
  };
}

const TITLE_CONTROL_CLEARANCE = 72;

/**
 * The grabber and a small title over a soft blur. The band takes its own touches, so dragging it
 * pulls the card down however far the form has scrolled.
 */
export function ImmersiveHeader({
  ink,
  title,
  top,
  grabber = true,
}: {
  ink: Ink;
  title: string;
  top: number;
  /** False on a full screen that cannot be pulled down. */
  grabber?: boolean;
}) {
  const side = useSideInsets();
  const band = top + IMMERSIVE_HEADER_BAND;
  const backdrop = useContext(HeaderBackdropContext);
  const grabberDrawn = useContext(SheetGrabberDrawnContext);
  const frame = immersiveHeaderFrame(side);
  return (
    <>
      <TopEdgeBlur dark firm height={band} backdrop={backdrop} />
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
          {grabber && !grabberDrawn ? (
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
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              ...type.headline,
              color: ink.label,
              left: frame.title.left,
              lineHeight: 44,
              position: "absolute",
              right: frame.title.right,
              textAlign: "center",
              top,
            }}
          >
            {title}
          </Text>
        </View>
      </CardDragArea>
    </>
  );
}

/** Gap between the header's controls and a notice floating under them. */
const NOTICE_GAP = 12;

/**
 * H50, H55, H59: the one whole-screen form of the app (creators and editors): a card on its own
 * wash, grabber and centered title over a soft blur, X and checkmark as glass buttons, and rows
 * padded clear of the system's side column while the wash runs under it. Host it in a
 * `RisingFormCard` route, or push it through `/form-screen` (`FormModalShell` `immersive`).
 */
export function FormCard({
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
  saveDisabled,
  saveLabel,
  saving,
  scrollRef,
  scrollTestID,
  title,
}: {
  /** The wash painted behind the whole card, under the side column too. */
  ambient: ReactNode;
  /** What the header's blur shows through, when it differs from `ambient`. */
  headerBackdrop?: ReactNode;
  children: ReactNode;
  closeDisabled?: boolean;
  /** The readable column the rows keep (`useParticipantLayout`). */
  contentKind?: ContentKind;
  /** Extra room under the last row for something docked over the bottom (`overlay`). */
  contentRoom?: number;
  ink?: Ink;
  /** Floats under the header's buttons, such as an error toast; `top` is where they end. */
  notice?: (top: number) => ReactNode;
  /** Leaves the route; inside a sheet route the X animates the card away first. */
  onClose: () => void;
  onSave: () => void;
  /** Drawn over the form and under the header, such as a panel docked at the bottom. */
  overlay?: ReactNode;
  saveDisabled: boolean;
  saveLabel?: string;
  saving: boolean;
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
  const noticeTop = chromeTop + 44 + NOTICE_GAP;
  return (
    <HeaderBackdropContext.Provider value={headerBackdrop}>
      <View style={{ flex: 1 }}>
        {ambient}
        <View style={StyleSheet.absoluteFill}>
          <ScrollView
            alwaysBounceVertical
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={{
              ...readable.content,
              gap: 22,
              paddingBottom: Math.max(32, insets.bottom + 16) + contentRoom,
              paddingLeft: 16 + side.left,
              paddingRight: 16 + side.right,
              paddingTop: chromeTop + IMMERSIVE_HEADER_BAND,
            }}
            contentInsetAdjustmentBehavior="never"
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            ref={scrollRef}
            scrollEnabled={!dragging}
            style={{ flex: 1 }}
            testID={scrollTestID}
          >
            <SortableScrollLock.Provider value={setDragging}>
              <InkContext.Provider value={ink}>{children}</InkContext.Provider>
            </SortableScrollLock.Provider>
          </ScrollView>
          {overlay}
          <ImmersiveHeader ink={ink} title={title} top={chromeTop} />
          <FloatingGlassButton
            accessibilityLabel={t("cancel")}
            colorScheme={ink.scheme}
            disabled={closeDisabled}
            icon="xmark"
            onPress={dismiss ?? onClose}
            side="left"
            tintColor={ink.label}
            top={chromeTop}
          />
          <FloatingGlassButton
            accessibilityLabel={saveLabel ?? t("save")}
            accessibilityState={{ busy: saving }}
            colorScheme={ink.scheme}
            disabled={saveDisabled}
            icon="checkmark"
            onPress={onSave}
            side="right"
            tintColor={ink.label}
            top={chromeTop}
          />
          {notice?.(noticeTop)}
          <ErrorToastHost top={noticeTop} />
        </View>
      </View>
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
  closed = false,
  dirty,
  onClosed,
}: {
  children: ReactNode;
  /** Set once the form is done (saved): the card slides away, then `onClosed` pops the route. */
  closed?: boolean;
  dirty: boolean;
  /** Leaves the route. */
  onClosed: () => void;
}) {
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (closed) setClosing(true);
  }, [closed]);
  const dismiss = useCallback(() => (dirty ? onClosed() : setClosing(true)), [dirty, onClosed]);
  return (
    <RisingCard closing={closing} onClosed={onClosed} onDismiss={dismiss}>
      <SheetDismissContext.Provider value={dismiss}>{children}</SheetDismissContext.Provider>
    </RisingCard>
  );
}
