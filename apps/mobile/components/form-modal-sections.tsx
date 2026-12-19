import { Stack } from "expo-router/stack";
import { type ReactNode, type Ref, useState } from "react";
import { ScrollView, Text, View, type ViewStyle } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetModal } from "@/components/app-sheet";
import { ErrorToastHost } from "@/components/error-toast-host";
import { FormCard } from "@/components/form-card";
import { BACKDROP_INK, type Ink, InkContext, useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { NativeFormSheet, useSheetDismiss } from "@/components/native-form-sheet";
import { FloatingGlassButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SortableScrollLock } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, radius, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

export {
  IMMERSIVE_HEADER_BAND,
  ImmersiveHeader,
  immersiveHeaderFrame,
} from "@/components/form-card";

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
  const nativeSheet = process.env.EXPO_OS === "ios";
  const nativeHeader = nativeSheet && !immersive && isRealLiquidGlassAvailable();
  // A sheet titles itself in the middle, so its column centers under that title.
  const readable = useParticipantLayout("form", true);
  const [dragging, setDragging] = useState(false);
  const ink = useInk();
  const sheetTop = 16;
  const sheet = (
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
          paddingTop: sheetTop,
        }}
      >
        {nativeHeader ? null : (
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
          <CloseButton ink={ink} onClose={onClose} top={sheetTop} />
          <FloatingGlassButton
            top={sheetTop}
            side="right"
            icon="checkmark"
            colorScheme={ink.scheme}
            tintColor={colors.accent}
            accessibilityLabel={t("save")}
            accessibilityState={{ busy: pending }}
            disabled={pending || saveDisabled || Boolean(placeholder)}
            onPress={onSave}
          />
        </>
      )}
      {notice?.(sheetTop + 44 + 12)}
      <ErrorToastHost top={sheetTop + 44 + 12} />
    </>
  );

  const content = immersive ? (
    <FormCard
      ambient={ambient}
      ink={{ ...BACKDROP_INK, sheetTint }}
      notice={notice}
      onClose={onClose}
      onSave={onSave}
      saveDisabled={pending || saveDisabled || Boolean(placeholder)}
      saving={pending}
      scrollRef={scrollRef}
      title={title}
    >
      {placeholder ?? children}
    </FormCard>
  ) : (
    sheet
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
