import { Stack } from "expo-router/stack";
import { type ReactNode, type Ref, useContext, useState } from "react";
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetGrabberDrawnContext, SheetModal } from "@/components/app-sheet";
import { ErrorToastHost } from "@/components/error-toast-host";
import {
  BACKDROP_INK,
  HeaderBackdropContext,
  type Ink,
  InkContext,
  useInk,
} from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { NativeFormSheet, useSheetDismiss } from "@/components/native-form-sheet";
import { FloatingGlassButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { CardDragArea } from "@/components/rising-card";
import { SortableScrollLock } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, radius, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** Height below the card's top inset that the title bar and its fade cover; rows rest under it. */
export const IMMERSIVE_HEADER_BAND = 72;

export function FormModalShell({
  ambient,
  children,
  immersive = false,
  notice,
  onClose,
  onSave,
  pending,
  placeholder,
  saveDisabled = false,
  scrollRef,
  sheetTint,
  title,
  visible,
}: {
  /** Painted behind the whole sheet, form and overlay alike. */
  ambient?: ReactNode;
  children: ReactNode;
  /** A whole-screen card that rises from the bottom, with floating controls and a painted backdrop. */
  immersive?: boolean;
  /** Floats under the header's buttons, such as an error toast; `top` is where they end. */
  notice?: (top: number) => ReactNode;
  onClose: () => void;
  onSave: () => void;
  pending: boolean;
  placeholder?: ReactNode;
  saveDisabled?: boolean;
  scrollRef?: Ref<ScrollView>;
  sheetTint?: string;
  title: string;
  visible: boolean;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();

  const nativeSheet = process.env.EXPO_OS === "ios";
  const nativeHeader = nativeSheet && !immersive && isRealLiquidGlassAvailable();
  // A sheet titles itself in the middle, so its column centers under that title.
  const readable = useParticipantLayout("form", true);
  const [dragging, setDragging] = useState(false);
  // The whole-screen card runs under the status bar.
  const cardTop = useCardChromeTop();
  const chromeTop = immersive ? cardTop : 16;
  const pageInk = useInk();
  const ink = immersive ? { ...BACKDROP_INK, sheetTint } : pageInk;
  const form = (
    <>
      <ScrollView
        alwaysBounceVertical
        scrollEnabled={!dragging}
        ref={scrollRef}
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior={nativeHeader ? "automatic" : "never"}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        style={{ flex: 1 }}
        contentContainerStyle={{
          ...readable.content,
          gap: 22,
          paddingHorizontal: 16,
          // The whole-screen card bleeds under the side column; its form stays clear of it.
          ...(immersive ? { paddingLeft: 16 + side.left, paddingRight: 16 + side.right } : null),
          paddingBottom: Math.max(32, insets.bottom + 16),
          paddingTop: immersive ? chromeTop + IMMERSIVE_HEADER_BAND : 16,
        }}
      >
        {nativeHeader || immersive ? null : (
          <View style={{ justifyContent: "center", minHeight: 44, paddingHorizontal: 52 }}>
            <Text
              accessibilityRole="header"
              selectable
              style={{
                color: colors.label,
                fontSize: type.title3.fontSize,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              {title}
            </Text>
          </View>
        )}
        <SortableScrollLock.Provider value={setDragging}>
          <InkContext.Provider value={ink}>{placeholder ?? children}</InkContext.Provider>
        </SortableScrollLock.Provider>
      </ScrollView>

      {nativeHeader ? (
        <>
          <Stack.Screen options={{ title }} />
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button icon="xmark" accessibilityLabel={t("cancel")} onPress={onClose} />
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              icon="checkmark"
              accessibilityLabel={t("save")}
              disabled={pending || saveDisabled || Boolean(placeholder)}
              onPress={onSave}
            />
          </Stack.Toolbar>
        </>
      ) : (
        <>
          {immersive ? <ImmersiveHeader ink={ink} title={title} top={chromeTop} /> : null}
          <CloseButton ink={ink} onClose={onClose} top={chromeTop} />
          <FloatingGlassButton
            top={chromeTop}
            side="right"
            icon="checkmark"
            colorScheme={ink.scheme}
            tintColor={immersive ? ink.label : colors.accent}
            accessibilityLabel={t("save")}
            accessibilityState={{ busy: pending }}
            disabled={pending || saveDisabled || Boolean(placeholder)}
            onPress={onSave}
          />
        </>
      )}
      {notice?.(chromeTop + 44 + 12)}
      <ErrorToastHost top={chromeTop + 44 + 12} />
    </>
  );

  // A native sheet sizes itself from a scroll view at the root, so only the card wraps it.
  const content = immersive ? (
    <HeaderBackdropContext.Provider value={ambient}>
      <View style={{ flex: 1 }}>
        {ambient}
        <View style={StyleSheet.absoluteFill}>{form}</View>
      </View>
    </HeaderBackdropContext.Provider>
  ) : (
    form
  );

  if (nativeSheet) {
    return visible ? (
      <NativeFormSheet
        content={content}
        onClose={onClose}
        route={immersive ? "/form-screen" : "/form-sheet"}
      />
    ) : null;
  }
  return (
    <SheetModal
      animationType="slide"
      fullScreen={immersive}
      onRequestClose={onClose}
      visible={visible}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AdaptiveFrame>{content}</AdaptiveFrame>
      </GestureHandlerRootView>
    </SheetModal>
  );
}

function CloseButton({ ink, onClose, top }: { ink: Ink; onClose: () => void; top: number }) {
  const { t } = useLocale();
  const dismiss = useSheetDismiss();
  return (
    <FloatingGlassButton
      top={top}
      side="left"
      icon="xmark"
      colorScheme={ink.scheme}
      tintColor={ink.label}
      accessibilityLabel={t("cancel")}
      onPress={dismiss ?? onClose}
    />
  );
}

/**
 * The grabber and a small title over a soft blur. The band takes its own touches, so dragging it
 * pulls the card down however far the form has scrolled.
 */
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
          style={{ height: top + 44, position: "absolute", top: 0, zIndex: 6, ...frame.band }}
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

export function FormModalTranslationsDisclosure({
  children,
  expanded,
  onToggle,
  onTranslate,
  translateAccessibilityState,
  translateAvailable,
  translateButtonStyle,
  translateDisabled,
  translating,
}: {
  children: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  onTranslate: () => void;
  translateAccessibilityState?: { busy?: boolean; disabled?: boolean };
  translateAvailable: boolean;
  translateButtonStyle?: Pick<ViewStyle, "minHeight" | "paddingHorizontal" | "paddingVertical">;
  translateDisabled: boolean;
  translating: boolean;
}) {
  const { t } = useLocale();

  return (
    <View style={{ gap: 8 }}>
      <View style={{ alignItems: "center", flexDirection: "row", gap: 8 }}>
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={t("translationsAndSettings")}
          accessibilityState={{ expanded }}
          hitSlop={8}
          onPress={onToggle}
          style={{
            alignItems: "center",
            flex: 1,
            flexDirection: "row",
            gap: 6,
            paddingVertical: 8,
          }}
        >
          <SymbolView
            name="chevron.right"
            tintColor={colors.secondaryLabel}
            size={13}
            weight="semibold"
            style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}
          />
          <Text
            style={{
              color: colors.secondaryLabel,
              fontSize: type.footnote.fontSize,
              fontWeight: "600",
            }}
          >
            {t("translationsAndSettings")}
          </Text>
        </PressableFeedback>
        {translateAvailable ? (
          <PressableFeedback
            feedback="opacity"
            accessibilityRole="button"
            accessibilityLabel={t("translateAutomatically")}
            accessibilityState={translateAccessibilityState}
            disabled={translateDisabled}
            onPress={onTranslate}
            style={{
              alignItems: "center",
              backgroundColor: colors.elevatedSurface,
              borderCurve: "continuous",
              borderRadius: radius.chip,
              flexDirection: "row",
              gap: 8,
              ...translateButtonStyle,
            }}
          >
            <SymbolView
              name="character.book.closed"
              tintColor={colors.accent}
              size={16}
              accessible={false}
            />
            <Text
              style={{
                color: colors.accent,
                fontSize: type.subhead.fontSize,
                fontWeight: "600",
              }}
            >
              {translating ? t("translatingInProgress") : t("translateAutomatically")}
            </Text>
          </PressableFeedback>
        ) : null}
      </View>
      {expanded ? children : null}
    </View>
  );
}
