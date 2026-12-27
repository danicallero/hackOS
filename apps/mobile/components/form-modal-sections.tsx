import { Stack } from "expo-router/stack";
import { type ComponentProps, type ReactNode, type Ref, useState } from "react";
import { type ScrollView, Text, View, type ViewStyle } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetModal } from "@/components/app-sheet";
import { ErrorToastHost } from "@/components/error-toast-host";
import { FormCard } from "@/components/form-card";
import { BACKDROP_INK, InkContext, useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { HeaderActions } from "@/components/header-actions";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { NativeFormSheet, useSheetDismiss } from "@/components/native-form-sheet";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SHEET_BAR_HEIGHT, SheetBar } from "@/components/sheet-scaffold";
import { SortableScrollLock } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { confirmDiscard } from "@/lib/discard-guard";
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
  dirty,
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
  ambient?: ReactNode;
  children: ReactNode;
  /** It holds input that closing would lose. */
  dirty: boolean;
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
  const close = dirty ? () => confirmDiscard(t, onClose) : onClose;
  const sheet = (
    <>
      <KeyboardScrollView
        alwaysBounceVertical
        scrollEnabled={!dragging}
        ref={scrollRef}
        contentInsetAdjustmentBehavior={nativeHeader ? "automatic" : "never"}
        style={{ flex: 1 }}
        contentContainerStyle={{
          ...readable.content,
          gap: 22,
          paddingHorizontal: 16,
          paddingBottom: Math.max(32, insets.bottom + 16),
          paddingTop: nativeHeader ? 16 : SHEET_BAR_HEIGHT,
        }}
      >
        <SortableScrollLock.Provider value={setDragging}>
          <InkContext.Provider value={ink}>{placeholder ?? children}</InkContext.Provider>
        </SortableScrollLock.Provider>
      </KeyboardScrollView>

      {nativeHeader ? (
        <>
          <Stack.Screen options={{ title }} />
          <HeaderActions
            left={[{ icon: "xmark", label: t("cancel"), onPress: close }]}
            right={[
              {
                icon: "checkmark",
                label: t("save"),
                prominent: true,
                disabled: pending || saveDisabled || Boolean(placeholder),
                onPress: onSave,
              },
            ]}
          />
        </>
      ) : (
        <FormSheetBar
          title={title}
          onClose={close}
          action={{
            icon: "checkmark",
            label: t("save"),
            prominent: true,
            busy: pending,
            disabled: saveDisabled || Boolean(placeholder),
            onPress: onSave,
          }}
        />
      )}
      {notice?.(SHEET_BAR_HEIGHT)}
      <ErrorToastHost top={SHEET_BAR_HEIGHT} />
    </>
  );

  const content = immersive ? (
    <FormCard
      ambient={ambient}
      ink={{ ...BACKDROP_INK, sheetTint }}
      notice={notice}
      onClose={close}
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
        dirty={dirty}
        onClose={onClose}
        route={immersive ? "/form-screen" : "/form-sheet"}
      />
    ) : null;
  }
  return (
    <SheetModal
      animationType="slide"
      fullScreen={immersive}
      onRequestClose={close}
      visible={visible}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AdaptiveFrame>{content}</AdaptiveFrame>
      </GestureHandlerRootView>
    </SheetModal>
  );
}

/** Rendered inside the sheet's route, where the card's own way out can be read. */
function FormSheetBar({
  onClose,
  ...bar
}: Pick<ComponentProps<typeof SheetBar>, "title" | "onClose" | "action">) {
  const dismiss = useSheetDismiss();
  return <SheetBar {...bar} closes="cancel" onClose={dismiss ?? onClose} />;
}

export function FormModalTranslationsDisclosure({
  children,
  expanded,
  onToggle,
  onTranslate,
  translateAvailable,
  translateButtonStyle,
  translateDisabled,
}: {
  children: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  onTranslate: () => void;
  translateAvailable: boolean;
  translateButtonStyle?: Pick<ViewStyle, "minHeight" | "paddingHorizontal" | "paddingVertical">;
  translateDisabled: boolean;
}) {
  const ink = useInk();
  const { t } = useLocale();

  return (
    <View style={{ gap: 8 }}>
      <TitleLine
        trailing={
          translateAvailable ? (
            <PressableFeedback
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel={t("toastTranslate")}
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
                name="sparkles"
                tintColor={colors.interactiveText}
                size={16}
                accessible={false}
              />
              <Text
                style={{
                  color: colors.interactiveText,
                  fontSize: type.subhead.fontSize,
                  fontWeight: "600",
                }}
              >
                {t("toastTranslate")}
              </Text>
            </PressableFeedback>
          ) : null
        }
      >
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={t("translationsAndSettings")}
          accessibilityState={{ expanded }}
          hitSlop={8}
          onPress={onToggle}
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: 6,
            paddingVertical: 8,
          }}
        >
          <SymbolView
            name="chevron.right"
            tintColor={ink.secondaryLabel}
            size={13}
            weight="semibold"
            style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}
          />
          <Text
            style={{
              color: ink.secondaryLabel,
              flexShrink: 1,
              fontSize: type.footnote.fontSize,
              fontWeight: "600",
            }}
          >
            {t("translationsAndSettings")}
          </Text>
        </PressableFeedback>
      </TitleLine>
      {expanded ? children : null}
    </View>
  );
}
