import { type ReactNode, useRef } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { InkTextInput, type InkTextInputRef } from "@/components/ink-text-input";
import { PressableFeedback, TapSurface } from "@/components/pressable-feedback";
import { SOCIAL_TILE_SIZE } from "@/components/social-glyph";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

export function VisibilityToggle({
  visible,
  label,
  onChange,
}: {
  visible: boolean;
  label: string;
  onChange: (visible: boolean) => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const onDark = ink.scheme === "dark";
  const fill = onDark ? colors.onBackdrop : colors.accent;
  return (
    <PressableFeedback
      accessibilityLabel={`${label}, ${t(visible ? "profileFieldVisible" : "profileFieldHidden")}`}
      accessibilityRole="switch"
      accessibilityState={{ checked: visible }}
      feedback="row"
      focusRadius={radius.container}
      hitSlop={8}
      onPress={() => onChange(!visible)}
      style={{
        alignItems: "center",
        backgroundColor: visible ? fill : ink.card,
        borderColor: visible ? fill : ink.separator,
        borderRadius: radius.container,
        borderWidth: 1,
        height: 28,
        justifyContent: "center",
        width: 28,
      }}
    >
      <SymbolView
        accessible={false}
        name={visible ? "eye" : "eye.slash"}
        size={15}
        tintColor={
          visible ? (onDark ? colors.onBackdropInverse : colors.accentText) : ink.secondaryLabel
        }
      />
    </PressableFeedback>
  );
}

const VALUE_LINE_HEIGHT = 22;
const ROW_HEIGHT = 56;
const EMPTY_ICON = "plus.circle.fill";
/** Where a row's text starts, the same as in the links beside it. */
export const PROFILE_ROW_INSET = space.lg + SOCIAL_TILE_SIZE + space.md;

export function DetailRow({
  icon,
  label,
  value,
  valueNode,
  trailing,
  dimmed = false,
  iconOnFirstLine = false,
}: {
  icon: SymbolViewProps["name"];
  label?: string;
  value: string;
  /** #934 */
  valueNode?: ReactNode;
  trailing?: ReactNode;
  dimmed?: boolean;
  /** For a value of many lines, whose middle can be far from where it starts. */
  iconOnFirstLine?: boolean;
}) {
  const ink = useInk();
  const { fontScale } = useWindowDimensions();
  const content = (
    <>
      <View
        style={{
          alignItems: "center",
          height: iconOnFirstLine ? VALUE_LINE_HEIGHT * fontScale : undefined,
          justifyContent: "center",
          width: SOCIAL_TILE_SIZE,
        }}
      >
        <SymbolView
          accessible={false}
          name={icon}
          size={icon === EMPTY_ICON ? 24 : 20}
          tintColor={ink.action}
        />
      </View>
      <View style={{ flex: 1, gap: 2, opacity: dimmed ? 0.4 : 1 }}>
        {label ? (
          <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>
            {label}
          </Text>
        ) : null}
        {valueNode ?? (
          <Text
            selectable
            style={{
              color: ink.label,
              fontSize: type.callout.fontSize,
              lineHeight: VALUE_LINE_HEIGHT,
            }}
          >
            {value}
          </Text>
        )}
      </View>
      {trailing}
    </>
  );
  const style = {
    alignItems: iconOnFirstLine ? ("flex-start" as const) : ("center" as const),
    flexDirection: "row" as const,
    gap: space.md,
    minHeight: ROW_HEIGHT,
    paddingHorizontal: space.lg,
    paddingVertical: iconOnFirstLine ? (ROW_HEIGHT - VALUE_LINE_HEIGHT) / 2 : 10,
  };
  if (valueNode || trailing) {
    return <View style={style}>{content}</View>;
  }
  return (
    <View accessible accessibilityLabel={label ? `${label}, ${value}` : value} style={style}>
      {content}
    </View>
  );
}

interface ProfileFieldProps {
  /** Read by assistive technology: no label is drawn. */
  name: string;
  /** Asks for the value while there is none. Never an example, which reads as an answer (H55). */
  prompt?: string;
  value: string;
  maxLength: number;
  onChangeText: (value: string) => void;
}

/** One value of one paragraph: it wraps like the text it becomes, and Return closes the keyboard. */
const ONE_PARAGRAPH = {
  multiline: true,
  returnKeyType: "done",
  scrollEnabled: false,
  submitBehavior: "blurAndSubmit",
} as const;

function withoutLineBreaks(text: string) {
  return text.replace(/\s*\n\s*/g, " ");
}

/** H55: the line under the name. Empty, a field to fill in; written, only the value. */
export function HeadlineField({
  name,
  prompt = name,
  value,
  onChangeText,
  ...field
}: ProfileFieldProps) {
  const ink = useInk();
  const input = useRef<InkTextInputRef>(null);
  const empty = value === "";
  return (
    <TapSurface
      accessible={false}
      onPress={() => input.current?.focus()}
      style={{
        alignItems: "center",
        backgroundColor: empty ? ink.card : "transparent",
        borderColor: empty ? ink.secondaryLabel : "transparent",
        borderCurve: "continuous",
        borderRadius: MIN_TARGET / 2,
        borderWidth: 1,
        flexDirection: "row",
        gap: space.sm,
        maxWidth: "100%",
        minHeight: MIN_TARGET,
        paddingHorizontal: space.md,
      }}
    >
      {empty ? (
        <SymbolView accessible={false} name={EMPTY_ICON} size={20} tintColor={ink.action} />
      ) : null}
      <InkTextInput
        {...ONE_PARAGRAPH}
        {...field}
        ref={input}
        accessibilityLabel={name}
        onChangeText={(text) => onChangeText(withoutLineBreaks(text))}
        placeholder={prompt}
        style={{
          color: ink.label,
          flexShrink: 1,
          fontSize: type.callout.fontSize,
          lineHeight: type.callout.lineHeight,
          minWidth: empty ? undefined : 160,
          padding: 0,
          // Centred, the cursor of an empty field would stand in the middle of its prompt.
          textAlign: empty ? "left" : "center",
        }}
        value={value}
      />
    </TapSurface>
  );
}

/** H55: a value written on its own row. The plus marks what is still to be filled in. */
export function ProfileFieldRow({
  icon,
  name,
  prompt = name,
  value,
  onChangeText,
  paragraphs = false,
  ...field
}: ProfileFieldProps & {
  /** Beside a written value. */
  icon: SymbolViewProps["name"];
  paragraphs?: boolean;
}) {
  const ink = useInk();
  const input = useRef<InkTextInputRef>(null);
  return (
    <TapSurface accessible={false} onPress={() => input.current?.focus()}>
      <DetailRow
        icon={value === "" ? EMPTY_ICON : icon}
        iconOnFirstLine={paragraphs}
        value={value}
        valueNode={
          <InkTextInput
            {...(paragraphs ? { multiline: true, scrollEnabled: false } : ONE_PARAGRAPH)}
            {...field}
            ref={input}
            accessibilityLabel={name}
            onChangeText={(text) => onChangeText(paragraphs ? text : withoutLineBreaks(text))}
            placeholder={prompt}
            style={{
              color: ink.label,
              fontSize: type.callout.fontSize,
              lineHeight: VALUE_LINE_HEIGHT,
              padding: 0,
              textAlignVertical: "top",
            }}
            value={value}
          />
        }
      />
    </TapSurface>
  );
}
