import type { Language } from "@hackos/shared/locale";
import {
  continueList,
  insertLink,
  type RunKind,
  type Selection,
  styledRuns,
  type TextEdit,
  toggleHeading,
  toggleList,
  toggleWrap,
} from "@hackos/shared/markdown-edit";
import {
  Children,
  type ComponentProps,
  isValidElement,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type MenuAction, MenuView } from "@/components/app-menu";
import { SheetModal, useSheetScroll } from "@/components/app-sheet";
import { BACKDROP_INK, HeaderBackdropContext, InkContext, useInk } from "@/components/form-ink";
import { IMMERSIVE_HEADER_BAND, ImmersiveHeader } from "@/components/form-modal-sections";
import { GlassView } from "@/components/glass-view";
import { MarkdownText } from "@/components/markdown-text";
import { NativeFormSheet } from "@/components/native-form-sheet";
import {
  AppSwitch,
  FloatingGlassButton,
  Separator,
  SWITCH_IN_ROW_STYLE,
} from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SortableScrollLock } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import type { SheetConfirm } from "@/components/titled-glass-sheet";
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, isAccessibilityTextSize, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export const FORM_LANGUAGES: Language[] = ["es", "gl", "en"];

export const languageCode = (language: Language) => language.toUpperCase();

export function GlassSection({ title, children }: { title?: string; children: ReactNode }) {
  const ink = useInk();
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <Text
          accessibilityRole="header"
          style={{
            ...type.headline,
            color: ink.secondaryLabel,
            paddingHorizontal: space.lg,
          }}
        >
          {title}
        </Text>
      ) : null}
      <View
        style={{
          backgroundColor: ink.glass,
          borderCurve: "continuous",
          borderRadius: radius.container,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
    </View>
  );
}

export function OptionRow({
  icon,
  label,
  value,
  muted = false,
  onPress,
}: {
  icon: SymbolName;
  label: string;
  value?: string;
  muted?: boolean;
  onPress?: () => void;
}) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const content = (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 52,
        paddingHorizontal: space.lg,
      }}
    >
      <SymbolView accessible={false} name={icon} size={20} tintColor={ink.secondaryLabel} />
      <View
        style={
          stacked
            ? { flex: 1, gap: space.hair, paddingVertical: space.row }
            : { alignItems: "center", flex: 1, flexDirection: "row", gap: space.md }
        }
      >
        <Text
          numberOfLines={stacked ? undefined : 1}
          style={{
            color: muted ? ink.tertiaryLabel : ink.label,
            flexGrow: stacked ? undefined : 1,
            fontSize: type.body.fontSize,
          }}
        >
          {label}
        </Text>
        {value ? (
          <Text
            numberOfLines={stacked ? undefined : 1}
            style={[
              { color: ink.secondaryLabel, fontSize: type.body.fontSize },
              stacked ? null : { flexShrink: 1, maxWidth: "67%", textAlign: "right" },
            ]}
          >
            {value}
          </Text>
        ) : null}
      </View>
      <SymbolView
        accessible={false}
        name="chevron.right"
        size={13}
        tintColor={ink.tertiaryLabel}
        weight="semibold"
      />
    </View>
  );
  if (!onPress) return content;
  return (
    <PressableFeedback
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityRole="button"
      feedback="opacity"
      onPress={onPress}
    >
      {content}
    </PressableFeedback>
  );
}

/** Only the value is the trigger, so UIKit anchors the menu to the trailing edge. */
export function MenuOptionRow({
  icon,
  label,
  value,
  actions,
  onSelect,
}: {
  icon: SymbolName;
  label: string;
  value: string;
  actions: MenuAction[];
  onSelect: (id: string) => void;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 52,
        paddingHorizontal: space.lg,
      }}
    >
      <SymbolView accessible={false} name={icon} size={20} tintColor={ink.secondaryLabel} />
      <TitleLine
        gap={space.md}
        style={{ flex: 1 }}
        trailing={
          <MenuView
            actions={actions}
            onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}
          >
            <View
              accessibilityLabel={label}
              accessibilityRole="button"
              accessibilityValue={{ text: value }}
              accessible
              style={{ alignItems: "center", flexDirection: "row", gap: space.sm, minHeight: 44 }}
            >
              <Text style={{ color: ink.secondaryLabel, fontSize: type.callout.fontSize }}>
                {value}
              </Text>
              <SymbolView
                accessible={false}
                name="chevron.up.chevron.down"
                size={14}
                tintColor={ink.secondaryLabel}
              />
            </View>
          </MenuView>
        }
      >
        <Text style={{ color: ink.label, fontSize: type.body.fontSize }}>{label}</Text>
      </TitleLine>
    </View>
  );
}

export function SwitchRow({
  icon,
  label,
  value,
  disabled = false,
  onChange,
}: {
  icon: SymbolName;
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 52,
        paddingHorizontal: space.lg,
      }}
    >
      <SymbolView accessible={false} name={icon} size={20} tintColor={ink.secondaryLabel} />
      <Text
        style={{
          color: disabled ? ink.tertiaryLabel : ink.label,
          flex: 1,
          fontSize: type.body.fontSize,
        }}
      >
        {label}
      </Text>
      <AppSwitch
        accessibilityLabel={label}
        disabled={disabled}
        ios_backgroundColor={ink.scheme ? colors.onBackdropTrack : undefined}
        onValueChange={onChange}
        style={SWITCH_IN_ROW_STYLE}
        value={value}
      />
    </View>
  );
}

export function ChoiceRow({
  label,
  selected,
  multiple = false,
  onPress,
}: {
  label: string;
  selected: boolean;
  multiple?: boolean;
  onPress: () => void;
}) {
  const ink = useInk();
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityState={{ checked: selected }}
      feedback="opacity"
      onPress={onPress}
    >
      <View
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.md,
          minHeight: 52,
          paddingHorizontal: space.lg,
        }}
      >
        <SymbolView
          accessible={false}
          name={selected ? "checkmark.circle.fill" : "circle"}
          size={24}
          tintColor={selected ? (ink.scheme ? ink.label : colors.accent) : ink.tertiaryLabel}
        />
        <Text style={{ color: ink.label, flex: 1, fontSize: type.body.fontSize }}>{label}</Text>
      </View>
    </PressableFeedback>
  );
}

export function ChoiceRows({ children, follows }: { children: ReactNode; follows?: boolean }) {
  return Children.toArray(children).map((child, position) => (
    <View key={isValidElement(child) ? child.key : undefined}>
      {position === 0 && !follows ? null : <Separator inset={space.lg + 24 + space.md} />}
      {child}
    </View>
  ));
}

export function ChoiceGroup({ children }: { children: ReactNode }) {
  return (
    <GlassSection>
      <ChoiceRows>{children}</ChoiceRows>
    </GlassSection>
  );
}

const CONFIRM_HEIGHT = 52;
const GLYPH_SIZE = 56;

/** Choices apply as they are made, so Confirm and close only dismiss unless `confirm` says more. */
export function OptionSheet({
  tint,
  icon,
  title,
  explanation,
  onClose,
  confirm,
  fullHeight = false,
  children,
}: {
  tint: string;
  icon: SymbolName;
  title: string;
  explanation?: string;
  onClose: () => void;
  confirm?: SheetConfirm;
  /** Opens to the top, with no half-height stop. */
  fullHeight?: boolean;
  children: ReactNode;
}) {
  const body = (
    // A picker opened from this sheet takes the same glass.
    <InkContext.Provider value={{ ...BACKDROP_INK, sheetTint: tint }}>
      <OptionSheetBody
        icon={icon}
        title={title}
        explanation={explanation}
        onClose={onClose}
        confirm={confirm}
        tint={tint}
      >
        {children}
      </OptionSheetBody>
    </InkContext.Provider>
  );
  if (process.env.EXPO_OS === "ios") {
    return (
      <NativeFormSheet
        route="/glass-sheet"
        fullHeight={fullHeight}
        content={body}
        onClose={onClose}
      />
    );
  }
  return (
    <SheetModal animationType="slide" onRequestClose={onClose} resizable={!fullHeight} visible>
      <GestureHandlerRootView style={{ backgroundColor: colors.background, flex: 1 }}>
        {body}
      </GestureHandlerRootView>
    </SheetModal>
  );
}

/** Only the header drags the card down, so reordering a row never closes it. */
export function ListScreen({
  ambient,
  tint,
  title,
  onClose,
  children,
}: {
  ambient: ReactNode;
  tint: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <EditorScreen ambient={ambient} onClose={onClose}>
      <InkContext.Provider value={{ ...BACKDROP_INK, sheetTint: tint }}>
        <ListScreenBody title={title} onClose={onClose}>
          {children}
        </ListScreenBody>
      </InkContext.Provider>
    </EditorScreen>
  );
}

function ListScreenBody({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ink = useInk();
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const chromeTop = useCardChromeTop();
  const side = useSideInsets();
  const [dragging, setDragging] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!dragging}
        contentContainerStyle={{
          gap: space.xl,
          padding: space.lg,
          paddingBottom: Math.max(space.xxxl, insets.bottom + space.lg),
          paddingLeft: space.lg + side.left,
          paddingRight: space.lg + side.right,
          paddingTop: chromeTop + IMMERSIVE_HEADER_BAND,
        }}
      >
        <SortableScrollLock.Provider value={setDragging}>{children}</SortableScrollLock.Provider>
      </ScrollView>
      <ImmersiveHeader ink={ink} title={title} top={chromeTop} />
      <FloatingGlassButton
        top={chromeTop}
        side="left"
        icon="chevron.down"
        colorScheme={ink.scheme}
        tintColor={ink.label}
        accessibilityLabel={t("close")}
        onPress={onClose}
      />
    </View>
  );
}

export function EditorScreen({
  ambient,
  onClose,
  children,
}: {
  ambient: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const body = (
    <InkContext.Provider value={BACKDROP_INK}>
      <HeaderBackdropContext.Provider value={ambient}>
        {ambient}
        {children}
      </HeaderBackdropContext.Provider>
    </InkContext.Provider>
  );
  if (process.env.EXPO_OS === "ios") {
    return <NativeFormSheet route="/form-screen" content={body} onClose={onClose} />;
  }
  return (
    <SheetModal animationType="slide" fullScreen onRequestClose={onClose} visible>
      <View style={{ backgroundColor: colors.background, flex: 1 }}>{body}</View>
    </SheetModal>
  );
}

function OptionSheetBody({
  icon,
  title,
  explanation,
  onClose,
  confirm,
  children,
  tint,
}: {
  icon: SymbolName;
  title: string;
  explanation?: string;
  onClose: () => void;
  confirm?: SheetConfirm;
  children: ReactNode;
  tint: string;
}) {
  const ink = useInk();
  const { t } = useLocale();
  const { label, busy = false, onPress } = confirm ?? { label: t("confirm"), onPress: onClose };
  const insets = useSafeAreaInsets();
  const confirmBottom = Math.max(space.lg, insets.bottom);
  const [dragging, setDragging] = useState(false);
  const sheetScroll = useSheetScroll();
  return (
    // iOS's form sheet only sizes a scroll view that is its first native child, with at most one
    // sibling, and draws an empty sheet otherwise: no wrapper, one overlay for what is pinned.
    <>
      <ScrollView
        {...sheetScroll}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!dragging}
        style={{ backgroundColor: tint, flex: 1 }}
        contentContainerStyle={{
          gap: space.xl,
          padding: space.lg,
          paddingBottom: confirmBottom + CONFIRM_HEIGHT + space.lg,
          paddingTop: space.xl,
        }}
      >
        <View
          style={{
            alignItems: "center",
            backgroundColor: ink.glass,
            borderRadius: radius.full,
            height: GLYPH_SIZE,
            justifyContent: "center",
            width: GLYPH_SIZE,
          }}
        >
          <SymbolView accessible={false} name={icon} size={26} tintColor={ink.label} />
        </View>
        <View style={{ gap: space.sm }}>
          <Text
            accessibilityRole="header"
            dynamicTypeRamp="title2"
            style={{ ...type.title2, color: ink.label }}
          >
            {title}
          </Text>
          {explanation ? (
            <Text style={{ ...type.body, color: ink.secondaryLabel }}>{explanation}</Text>
          ) : null}
        </View>
        <SortableScrollLock.Provider value={setDragging}>{children}</SortableScrollLock.Provider>
      </ScrollView>
      <View collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <PressableFeedback
          accessibilityLabel={label}
          accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          feedback="opacity"
          onPress={onPress}
          style={{
            alignItems: "center",
            backgroundColor: colors.onBackdrop,
            borderRadius: radius.full,
            bottom: confirmBottom,
            justifyContent: "center",
            left: space.lg,
            minHeight: CONFIRM_HEIGHT,
            position: "absolute",
            right: space.lg,
          }}
        >
          <Text
            style={{
              color: colors.onBackdropInverse,
              fontSize: type.headline.fontSize,
              fontWeight: type.headline.fontWeight,
            }}
          >
            {label}
          </Text>
        </PressableFeedback>
        <FloatingGlassButton
          // Centred on the line of the round glyph opposite.
          top={space.xl + (GLYPH_SIZE - 44) / 2}
          side="right"
          icon="xmark"
          colorScheme={ink.scheme}
          tintColor={ink.label}
          accessibilityLabel={t("close")}
          onPress={onClose}
        />
      </View>
    </>
  );
}

export function LanguageMenu({
  current,
  onSelect,
  onTranslate,
  modified,
  translateLabel,
  translateEnabled,
  tag,
}: {
  current: Language;
  onSelect: (language: Language) => void;
  onTranslate?: () => void;
  /** The text changed since it was last translated: the action comes out of the menu. */
  modified: boolean;
  translateLabel: string;
  translateEnabled: boolean;
  tag: (language: Language) => string;
}) {
  const ink = useInk();
  const { t } = useLocale();
  return (
    <View style={{ alignItems: "center", flexDirection: "row" }}>
      {onTranslate && modified ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityLabel={translateLabel}
          accessibilityRole="button"
          onPress={onTranslate}
          style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
        >
          <SymbolView accessible={false} name="sparkles" size={20} tintColor={ink.secondaryLabel} />
        </PressableFeedback>
      ) : null}
      <MenuView
        actions={[
          ...FORM_LANGUAGES.map((language) => ({
            id: language,
            title: tag(language),
            state: current === language ? ("on" as const) : ("off" as const),
          })),
          ...(onTranslate
            ? [
                {
                  id: "translate",
                  title: translateLabel,
                  image: "sparkles" as const,
                  attributes: { disabled: !translateEnabled },
                },
              ]
            : []),
        ]}
        onPressAction={({ nativeEvent }) => {
          if (nativeEvent.event === "translate") onTranslate?.();
          else onSelect(nativeEvent.event as Language);
        }}
      >
        <View
          accessibilityLabel={`${t("scheduleWritingLanguage")}, ${tag(current)}`}
          accessibilityRole="button"
          style={{ alignItems: "center", flexDirection: "row", gap: space.xs, minHeight: 44 }}
        >
          <SymbolView
            accessible={false}
            name="translate"
            size={20}
            tintColor={ink.secondaryLabel}
          />
          <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>
            {languageCode(current)}
          </Text>
        </View>
      </MenuView>
    </View>
  );
}

/** iOS does not resize a full-screen card for the keyboard. */
function useKeyboardOverlap() {
  const { height } = useWindowDimensions();
  const [top, setTop] = useState(() => Keyboard.metrics()?.screenY);
  useEffect(() => {
    const change = Keyboard.addListener("keyboardWillChangeFrame", (event) =>
      setTop(event.endCoordinates.screenY),
    );
    return () => change.remove();
  }, []);
  return top === undefined ? 0 : Math.max(0, height - top);
}

type FormatAction = "h1" | "h2" | "bold" | "italic" | "link" | "bullets" | "numbers";

function applyFormat(text: string, selection: Selection, action: FormatAction): TextEdit {
  switch (action) {
    case "h1":
      return toggleHeading(text, selection, 1);
    case "h2":
      return toggleHeading(text, selection, 2);
    case "bold":
      return toggleWrap(text, selection, "**");
    case "italic":
      return toggleWrap(text, selection, "*");
    case "link":
      return insertLink(text, selection);
    case "bullets":
      return toggleList(text, selection, false);
    case "numbers":
      return toggleList(text, selection, true);
  }
}

function FormatToolbar({
  onFormat,
  onDismiss,
}: {
  onFormat: (action: FormatAction) => void;
  onDismiss: () => void;
}) {
  const ink = useInk();
  const { t } = useLocale();
  const button = (action: FormatAction, label: string, content: ReactNode) => (
    <PressableFeedback
      key={action}
      accessibilityLabel={label}
      accessibilityRole="button"
      feedback="opacity"
      onPress={() => onFormat(action)}
      style={{ alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 40 }}
    >
      {content}
    </PressableFeedback>
  );
  const glyph = (text: string, style: object = {}) => (
    <Text style={{ color: ink.label, fontSize: type.body.fontSize, ...style }}>{text}</Text>
  );
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
      }}
    >
      <GlassView
        colorScheme={ink.scheme}
        glassEffectStyle="regular"
        style={{
          alignItems: "center",
          borderRadius: radius.full,
          flex: 1,
          flexDirection: "row",
          justifyContent: "space-between",
          paddingHorizontal: space.sm,
        }}
      >
        {button(
          "h1",
          t("descriptionFormatHeading1"),
          glyph("H1", { fontWeight: type.headline.fontWeight }),
        )}
        {button(
          "h2",
          t("descriptionFormatHeading2"),
          glyph("H2", { fontWeight: type.headline.fontWeight }),
        )}
        {button("bold", t("descriptionFormatBold"), glyph("B", { fontWeight: "700" }))}
        {button("italic", t("descriptionFormatItalic"), glyph("I", { fontStyle: "italic" }))}
        {button(
          "link",
          t("descriptionFormatLink"),
          <SymbolView accessible={false} name="link" size={19} tintColor={ink.label} />,
        )}
        {button(
          "bullets",
          t("descriptionFormatBullets"),
          <SymbolView accessible={false} name="list.bullet" size={19} tintColor={ink.label} />,
        )}
        {button(
          "numbers",
          t("descriptionFormatNumbers"),
          <SymbolView accessible={false} name="list.number" size={19} tintColor={ink.label} />,
        )}
      </GlassView>
      <GlassView
        colorScheme={ink.scheme}
        glassEffectStyle="regular"
        isInteractive
        style={{ alignItems: "center", borderRadius: radius.full, height: 44, width: 44 }}
      >
        <PressableFeedback
          accessibilityLabel={t("descriptionFormatHideKeyboard")}
          accessibilityRole="button"
          feedback="opacity"
          onPress={onDismiss}
          style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
        >
          <SymbolView
            accessible={false}
            name="keyboard.chevron.compact.down"
            size={19}
            tintColor={ink.label}
          />
        </PressableFeedback>
      </GlassView>
    </View>
  );
}

const RUN_STYLES: Record<RunKind, TextStyle> = {
  plain: {},
  marker: { color: colors.tertiaryLabel },
  bold: { fontWeight: type.headline.fontWeight },
  italic: { fontStyle: "italic" },
  link: { color: colors.interactiveText, textDecorationLine: "underline" },
  // The extra line height falls above a heading, which would otherwise touch the line before it.
  h1: {
    ...type.title,
    fontWeight: type.headline.fontWeight,
    lineHeight: type.title.lineHeight + space.md,
  },
  h2: {
    ...type.title2,
    fontWeight: type.headline.fontWeight,
    lineHeight: type.title2.lineHeight + space.md,
  },
  h3: { ...type.headline, lineHeight: type.headline.lineHeight + space.md },
};

export function DescriptionEditor({
  value,
  onChange,
  onClose,
  placeholder,
  menu,
}: {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  placeholder: string;
  menu: ReactNode;
}) {
  const ink = useInk();
  const insets = useSafeAreaInsets();
  const chromeTop = useCardChromeTop();
  const side = useSideInsets();
  const { t } = useLocale();
  const input = useRef<TextInput>(null);
  const current = useRef<Selection>({ start: value.length, end: value.length });
  const pending = useRef<Selection | null>(null);
  function moveCursor(selection: Selection) {
    current.current = selection;
    pending.current = selection;
  }
  // iOS keeps the cursor's distance from the end when it swaps the styled text in, so a cursor
  // placed before the new text arrives lands inside a word: place it a frame after.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the text changes
  useEffect(() => {
    const next = pending.current;
    if (!next) return;
    const frame = requestAnimationFrame(() => {
      pending.current = null;
      input.current?.setSelection(next.start, next.end);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const [previewing, setPreviewing] = useState(false);
  const runs = useMemo(() => styledRuns(value), [value]);
  const keyboardOverlap = useKeyboardOverlap();
  const toolbar = (
    <FormatToolbar
      onDismiss={() => input.current?.blur()}
      onFormat={(action) => {
        const edit = applyFormat(value, current.current, action);
        moveCursor(edit.selection);
        onChange(edit.text);
      }}
    />
  );
  return (
    <View style={{ flex: 1, paddingBottom: keyboardOverlap || insets.bottom }}>
      <View style={{ height: chromeTop + IMMERSIVE_HEADER_BAND }} />
      {previewing ? (
        <ScrollView
          contentContainerStyle={{
            padding: space.lg,
            paddingLeft: space.lg + side.left,
            paddingRight: space.lg + side.right,
            paddingTop: space.xxl,
          }}
        >
          <MarkdownText>{value}</MarkdownText>
        </ScrollView>
      ) : (
        <>
          <TextInput
            ref={input}
            accessibilityLabel={placeholder}
            autoFocus
            multiline
            onChangeText={(next) => {
              const edit = continueList(value, next, current.current);
              if (edit) moveCursor(edit.selection);
              onChange(edit ? edit.text : next);
            }}
            onSelectionChange={(event) => {
              current.current = event.nativeEvent.selection;
            }}
            placeholder={placeholder}
            placeholderTextColor={ink.tertiaryLabel}
            style={{
              color: ink.label,
              flex: 1,
              fontSize: type.body.fontSize,
              lineHeight: 24,
              padding: space.lg,
              paddingLeft: space.lg + side.left,
              paddingRight: space.lg + side.right,
              textAlignVertical: "top",
            }}
          >
            {runs.map((run, position) => (
              // Runs only ever change as a whole, and joined they are the typed text.
              <Text
                // biome-ignore lint/suspicious/noArrayIndexKey: runs have no identity beyond their position
                key={position}
                style={[
                  RUN_STYLES[run.kind],
                  run.kind === "marker" ? { color: ink.tertiaryLabel } : null,
                  run.kind === "link" && ink.scheme ? { color: ink.label } : null,
                  // iOS takes a line's height from its first character: the heading's "#".
                  run.kind === "marker"
                    ? { lineHeight: RUN_STYLES[runs[position + 1]?.kind ?? "plain"].lineHeight }
                    : null,
                ]}
              >
                {run.text}
              </Text>
            ))}
          </TextInput>
          {toolbar}
        </>
      )}
      <ImmersiveHeader ink={ink} title={placeholder} top={chromeTop} />
      <FloatingGlassButton
        top={chromeTop}
        side="left"
        icon="chevron.down"
        colorScheme={ink.scheme}
        tintColor={ink.label}
        accessibilityLabel={t("close")}
        onPress={onClose}
      />
      <View
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.sm,
          position: "absolute",
          right: space.lg + side.right,
          top: chromeTop,
          zIndex: zIndex.bandControl,
        }}
      >
        {menu}
        <GlassView
          colorScheme={ink.scheme}
          glassEffectStyle="regular"
          isInteractive
          style={{ alignItems: "center", borderRadius: radius.full, height: 44, width: 44 }}
        >
          <PressableFeedback
            accessibilityLabel={previewing ? t("descriptionEdit") : t("descriptionPreview")}
            accessibilityRole="button"
            accessibilityState={{ selected: previewing }}
            feedback="opacity"
            onPress={() => setPreviewing((current) => !current)}
            style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
          >
            <SymbolView
              accessible={false}
              name={previewing ? "pencil" : "eye"}
              size={19}
              tintColor={ink.label}
            />
          </PressableFeedback>
        </GlassView>
      </View>
    </View>
  );
}
