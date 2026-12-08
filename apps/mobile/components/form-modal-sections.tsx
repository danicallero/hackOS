import MaskedView from "@react-native-masked-view/masked-view";
import { Stack } from "expo-router/stack";
import { type ReactNode, type Ref, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetModal } from "@/components/app-sheet";
import { BACKDROP_INK, type Ink, InkContext, useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { NativeFormSheet, useSheetDismiss } from "@/components/native-form-sheet";
import { FloatingGlassButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { CardDragArea } from "@/components/rising-card";
import { SortableScrollLock } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, radius, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

export function FormModalShell({
  ambient,
  children,
  immersive = false,
  notice,
  onClose,
  onSave,
  pending,
  placeholder,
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
  scrollRef?: Ref<ScrollView>;
  sheetTint?: string;
  title: string;
  visible: boolean;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();

  const nativeSheet = process.env.EXPO_OS === "ios";
  const nativeHeader = nativeSheet && !immersive && isRealLiquidGlassAvailable();
  // A sheet titles itself in the middle, so its column centers under that title.
  const readable = useParticipantLayout("form", true);
  const [dragging, setDragging] = useState(false);
  // The whole-screen card runs under the status bar.
  const chromeTop = immersive ? insets.top + 18 : 16;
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
          paddingBottom: Math.max(32, insets.bottom + 16),
          paddingTop: immersive ? chromeTop + 56 : 16,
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
              disabled={pending || Boolean(placeholder)}
              onPress={onSave}
            />
          </Stack.Toolbar>
        </>
      ) : (
        <>
          {immersive ? (
            <ImmersiveHeader ambient={ambient} ink={ink} title={title} top={chromeTop} />
          ) : null}
          <CloseButton ink={ink} onClose={onClose} top={chromeTop} />
          <FloatingGlassButton
            top={chromeTop}
            side="right"
            icon="checkmark"
            colorScheme={ink.scheme}
            tintColor={immersive ? ink.label : colors.accent}
            accessibilityLabel={t("save")}
            accessibilityState={{ busy: pending }}
            disabled={pending || Boolean(placeholder)}
            onPress={onSave}
          />
        </>
      )}
      {notice?.(chromeTop + 44 + 12)}
    </>
  );

  // A native sheet sizes itself from a scroll view at the root, so only the card wraps it.
  const content = immersive ? (
    <View style={{ flex: 1 }}>
      {ambient}
      <View style={StyleSheet.absoluteFill}>{form}</View>
    </View>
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
    <SheetModal animationType="slide" onRequestClose={onClose} visible={visible}>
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
export function ImmersiveHeader({
  ambient,
  ink,
  title,
  top,
  grabber = true,
}: {
  ambient: ReactNode;
  ink: Ink;
  title: string;
  top: number;
  /** False on a full screen that cannot be pulled down. */
  grabber?: boolean;
}) {
  const window = useWindowDimensions();
  const side = useSideInsets();
  const band = top + 72;
  return (
    <>
      <TopEdgeBlur dark height={band} />
      {/* The page's own colour over the blur, so rows passing under the title fade out. */}
      <MaskedView
        pointerEvents="none"
        style={{
          height: band,
          left: 0,
          opacity: 0.9,
          position: "absolute",
          right: 0,
          top: 0,
          zIndex: 5,
        }}
        maskElement={
          <View
            style={{
              experimental_backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,1) 0px, rgba(0,0,0,1) ${top + 36}px, rgba(0,0,0,0) ${band}px)`,
              flex: 1,
            }}
          />
        }
      >
        <View style={{ height: window.height }}>{ambient}</View>
      </MaskedView>
      <CardDragArea>
        <View
          collapsable={false}
          style={{ height: top + 44, left: 0, position: "absolute", right: 0, top: 0, zIndex: 6 }}
        >
          {grabber ? (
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
              left: 72 + side.left,
              lineHeight: 44,
              position: "absolute",
              right: 72 + side.right,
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
