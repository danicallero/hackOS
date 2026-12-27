import { joinNames } from "@hackos/shared/intl";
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
  isValidElement,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ScrollView, Text, type TextStyle, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MenuView } from "@/components/app-menu";
import { SheetModal } from "@/components/app-sheet";
import { BACKDROP_INK, HeaderBackdropContext, InkContext, useInk } from "@/components/form-ink";
import { IMMERSIVE_HEADER_BAND, ImmersiveHeader } from "@/components/form-modal-sections";
import { GlassIconButton, IconButton } from "@/components/glass-icon-button";
import { GlassView } from "@/components/glass-view";
import { InkTextInput, type InkTextInputRef } from "@/components/ink-text-input";
import { KeyboardRoomView } from "@/components/keyboard-room-view";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { MarkdownText } from "@/components/markdown-text";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { FloatingGlassButton, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SortableScrollLock } from "@/components/sortable-list";
import { NoticeSurface } from "@/components/status-notice";
import { SymbolView } from "@/components/symbol";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

export const FORM_LANGUAGES: Language[] = ["es", "gl", "en"];

export const languageCode = (language: Language) => language.toUpperCase();

export function ChoiceRows({ children, follows }: { children: ReactNode; follows?: boolean }) {
  return Children.toArray(children).map((child, position) => (
    <View key={isValidElement(child) ? child.key : undefined}>
      {position === 0 && !follows ? null : <Separator inset={space.lg} />}
      {child}
    </View>
  ));
}

export function ChoiceGroup({ children }: { children: ReactNode }) {
  return (
    <Section>
      <ChoiceRows>{children}</ChoiceRows>
    </Section>
  );
}

/** Choices apply as they are made, so Confirm and close only dismiss. */
export function OptionSheet({
  tint,
  title,
  onClose,
  children,
}: {
  tint: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <TitledGlassSheet
      tint={tint}
      title={title}
      onClose={onClose}
      confirm={{ label: t("confirm"), onPress: onClose }}
    >
      {children}
    </TitledGlassSheet>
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
  const readable = useParticipantLayout("form", true);
  const [dragging, setDragging] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <KeyboardScrollView
        scrollEnabled={!dragging}
        contentContainerStyle={{
          ...readable.content,
          gap: space.xl,
          paddingBottom: Math.max(space.xxxl, insets.bottom + space.lg),
          paddingLeft: readable.gutter + side.left,
          paddingRight: readable.gutter + side.right,
          paddingTop: chromeTop + IMMERSIVE_HEADER_BAND,
        }}
      >
        <SortableScrollLock.Provider value={setDragging}>{children}</SortableScrollLock.Provider>
      </KeyboardScrollView>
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
        <NoticeSurface>{children}</NoticeSurface>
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

/** H50: the one language control of a multilingual field; it says which field and what is missing. */
export function LanguageMenu({
  field,
  missing,
  current,
  onSelect,
  onTranslate,
  modified,
  translateLabel,
  translateEnabled,
  tag,
  move,
}: {
  /** The field it sits beside, for screen readers: the same menu appears in several. */
  field: string;
  /** Languages this field still lacks. */
  missing: Language[];
  current: Language;
  onSelect: (language: Language) => void;
  onTranslate?: () => void;
  /** The text changed since it was last translated: the action comes out of the menu. */
  modified: boolean;
  translateLabel: string;
  translateEnabled: boolean;
  tag: (language: Language) => string;
  /** Files the text under the language it is really in; with text already there, both swap. */
  move: { written: Language[]; onMove: (to: Language) => void };
}) {
  const ink = useInk();
  const { t, language: reader } = useLocale();
  // Inside a sentence only English writes a language with a capital.
  const inSentence = (language: Language) =>
    reader === "en" ? tag(language) : tag(language).toLowerCase();
  const label = [
    field,
    `${t("scheduleWritingLanguage")}: ${tag(current)}`,
    ...(missing.length > 0
      ? [t("missingInLanguages", { languages: joinNames(reader, missing.map(inSentence)) })]
      : []),
  ].join(", ");
  return (
    <View style={{ alignItems: "center", flexDirection: "row" }}>
      {onTranslate && modified ? (
        <IconButton
          icon="sparkles"
          iconSize={20}
          tintColor={ink.secondaryLabel}
          accessibilityLabel={`${translateLabel}, ${field}`}
          onPress={onTranslate}
        />
      ) : null}
      <MenuView
        accessibilityLabel={label}
        actions={[
          ...FORM_LANGUAGES.map((language) => ({
            id: language,
            title: missing.includes(language)
              ? t("languageMissing", { language: tag(language) })
              : tag(language),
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
          ...(move.written.includes(current)
            ? FORM_LANGUAGES.filter((language) => language !== current).map((language) => ({
                id: `move-${language}`,
                title: t(
                  move.written.includes(language) ? "swapTextWithLanguage" : "textIsInLanguage",
                  { language: inSentence(language) },
                ),
                image: "arrow.left.arrow.right" as const,
              }))
            : []),
        ]}
        onPressAction={({ nativeEvent }) => {
          const { event } = nativeEvent;
          const target = FORM_LANGUAGES.find((language) => event === `move-${language}`);
          if (target) move.onMove(target);
          else if (event === "translate") onTranslate?.();
          else onSelect(event as Language);
        }}
      >
        <View
          accessibilityLabel={label}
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
          {missing.length > 0 ? (
            <View
              testID="missing-languages"
              style={{
                backgroundColor: ink.label,
                borderRadius: radius.full,
                height: 6,
                width: 6,
              }}
            />
          ) : null}
        </View>
      </MenuView>
    </View>
  );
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
      <GlassIconButton
        icon="keyboard.chevron.compact.down"
        accessibilityLabel={t("descriptionFormatHideKeyboard")}
        onPress={onDismiss}
      />
    </View>
  );
}

const RUN_STYLES: Record<RunKind, TextStyle> = {
  plain: {},
  marker: {},
  bold: { fontWeight: type.headline.fontWeight },
  italic: { fontStyle: "italic" },
  link: { textDecorationLine: "underline" },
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
  const readable = useParticipantLayout("form", true);
  const page = {
    paddingLeft: readable.gutter + side.left,
    paddingRight: readable.gutter + side.right,
  };
  const input = useRef<InkTextInputRef>(null);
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
    <KeyboardRoomView rest={insets.bottom} style={{ flex: 1 }}>
      <View style={{ height: chromeTop + IMMERSIVE_HEADER_BAND }} />
      {previewing ? (
        <ScrollView
          contentContainerStyle={{
            ...readable.content,
            ...page,
            paddingBottom: space.lg,
            paddingTop: space.xxl,
          }}
        >
          <MarkdownText>{value}</MarkdownText>
        </ScrollView>
      ) : (
        <>
          <InkTextInput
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
            style={{
              alignSelf: readable.content.alignSelf,
              maxWidth: readable.content.maxWidth,
              width: readable.content.width,
              color: ink.label,
              flex: 1,
              fontSize: type.body.fontSize,
              lineHeight: 24,
              paddingVertical: space.lg,
              ...page,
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
                  run.kind === "marker" ? { color: ink.placeholder } : null,
                  run.kind === "link" ? { color: ink.action } : null,
                  // iOS takes a line's height from its first character: the heading's "#".
                  run.kind === "marker"
                    ? { lineHeight: RUN_STYLES[runs[position + 1]?.kind ?? "plain"].lineHeight }
                    : null,
                ]}
              >
                {run.text}
              </Text>
            ))}
          </InkTextInput>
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
        <GlassIconButton
          icon={previewing ? "pencil" : "eye"}
          accessibilityLabel={previewing ? t("descriptionEdit") : t("descriptionPreview")}
          accessibilityState={{ selected: previewing }}
          onPress={() => setPreviewing((current) => !current)}
        />
      </View>
    </KeyboardRoomView>
  );
}
