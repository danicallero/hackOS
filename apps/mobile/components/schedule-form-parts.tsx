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
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export const FORM_LANGUAGES: Language[] = ["es", "gl", "en"];

/** The short code a language shows next to the translator icon. */
export const languageCode = (language: Language) => language.toUpperCase();

/** A translucent rounded card, flat over the category backdrop, with an optional heading above it like the Options group. */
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

/**
 * A row of an options card laid out as a leading glyph, the name, and the current value at
 * the trailing edge with a chevron (opens something) or up-down glyph (opens a menu).
 */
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
  /** Placeholder look, for a row that shows what to fill in until it has a value. */
  muted?: boolean;
  onPress?: () => void;
}) {
  const ink = useInk();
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
      <Text
        numberOfLines={1}
        style={{
          color: muted ? ink.tertiaryLabel : ink.label,
          flexGrow: 1,
          fontSize: type.body.fontSize,
        }}
      >
        {label}
      </Text>
      {value ? (
        <Text
          numberOfLines={1}
          style={{
            color: ink.secondaryLabel,
            flexShrink: 1,
            fontSize: type.body.fontSize,
            maxWidth: "55%",
            textAlign: "right",
          }}
        >
          {value}
        </Text>
      ) : null}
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

/**
 * An options row whose value is a dropdown. Only the value is the menu's trigger, so the label
 * keeps the leading edge and UIKit anchors the menu to the trailing one, as in Settings' rows.
 */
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
      <Text style={{ color: ink.label, flex: 1, fontSize: type.body.fontSize }}>{label}</Text>
      <MenuView actions={actions} onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}>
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
    </View>
  );
}

/** An options row whose trailing control is a switch. */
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

/** A selectable row of a sheet's grouped card: radio when single choice, check when several. */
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

/** Rows of a card; every one but the first gets a hairline above it, or all when `follows`. */
export function ChoiceRows({ children, follows }: { children: ReactNode; follows?: boolean }) {
  return Children.toArray(children).map((child, position) => (
    <View key={isValidElement(child) ? child.key : undefined}>
      {position === 0 && !follows ? null : <Separator inset={space.lg + 24 + space.md} />}
      {child}
    </View>
  ));
}

/** Choice rows as a grouped card of their own. */
export function ChoiceGroup({ children }: { children: ReactNode }) {
  return (
    <GlassSection>
      <ChoiceRows>{children}</ChoiceRows>
    </GlassSection>
  );
}

const CONFIRM_HEIGHT = 52;
const GLYPH_SIZE = 56;

/**
 * An option sheet: a round glyph, a bold title, an optional one-line consequence, the
 * choices in grouped cards and a full-width Confirm. Choices apply as they are made, so Confirm
 * and the close button only dismiss. It is its own glass sheet over the creator, so the
 * creator keeps its place underneath.
 */
export function OptionSheet({
  tint,
  icon,
  title,
  explanation,
  onClose,
  children,
}: {
  /** A translucent wash of the category over the sheet's glass. */
  tint: string;
  icon: SymbolName;
  title: string;
  explanation?: string;
  onClose: () => void;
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
        tint={tint}
      >
        {children}
      </OptionSheetBody>
    </InkContext.Provider>
  );
  if (process.env.EXPO_OS === "ios") {
    return <NativeFormSheet route="/glass-sheet" content={body} onClose={onClose} />;
  }
  return (
    <SheetModal animationType="slide" onRequestClose={onClose} resizable visible>
      <GestureHandlerRootView style={{ backgroundColor: colors.background, flex: 1 }}>
        {body}
      </GestureHandlerRootView>
    </SheetModal>
  );
}

/**
 * A full screen of lists and fields over the creator, with room to read and reorder them. Only
 * its header drags the card down, so dragging a row never closes it.
 */
export function ListScreen({
  ambient,
  tint,
  title,
  onClose,
  children,
}: {
  ambient: ReactNode;
  /** The wash of a picker opened from here. */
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

/** A full-screen editor over the creator: a card rising from the bottom, on the same backdrop. */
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
  children,
  tint,
}: {
  icon: SymbolName;
  title: string;
  explanation?: string;
  onClose: () => void;
  children: ReactNode;
  tint: string;
}) {
  const ink = useInk();
  const { t } = useLocale();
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
          <Text accessibilityRole="header" style={{ ...type.title2, color: ink.label }}>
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
          accessibilityLabel={t("confirm")}
          accessibilityRole="button"
          feedback="opacity"
          onPress={onClose}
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
            {t("confirm")}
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

/**
 * Translator dropdown: picks the language the title and description are being written in. The
 * automatic translation fills the blank languages from what has been written.
 */
export function LanguageMenu({
  current,
  onSelect,
  onTranslate,
  translateLabel,
  translateEnabled,
  tag,
}: {
  current: Language;
  onSelect: (language: Language) => void;
  onTranslate?: () => void;
  translateLabel: string;
  translateEnabled: boolean;
  tag: (language: Language) => string;
}) {
  const ink = useInk();
  const { t } = useLocale();
  return (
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
        <SymbolView accessible={false} name="translate" size={20} tintColor={ink.secondaryLabel} />
        <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>
          {languageCode(current)}
        </Text>
      </View>
    </MenuView>
  );
}

/** The height the keyboard covers; iOS does not resize a full-screen card for it. */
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

/** Markdown formatting above the keyboard: headings, bold, italic, link and lists. */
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
  link: { color: colors.accent, textDecorationLine: "underline" },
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

/**
 * The description's editor, filling the sheet. The text is styled as it will read, with only the
 * Markdown markers muted, so what is typed or pasted is already shown formatted; the eye switches
 * to the finished rendering.
 */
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
