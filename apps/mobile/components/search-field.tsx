import { useState } from "react";
import { View } from "react-native";
import { useInk } from "@/components/form-ink";
import { InkTextInput } from "@/components/ink-text-input";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { MIN_TARGET, radius, space, type } from "@/theme";

const GLYPH = 17;

/** R025: the search inside a page or a sheet, never beside the native one in the header. */
export function SearchField({
  placeholder,
  label = placeholder,
  value,
  onChange,
  onSubmit,
  autoFocus,
  disabled = false,
  onCard = false,
}: {
  placeholder: string;
  /** When the placeholder says what to type and not what is searched. */
  label?: string;
  value?: string;
  onChange: (text: string) => void;
  /** For a search that only runs when asked: the magnifier runs it too. */
  onSubmit?: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Inside a card, where the field needs a ground of its own. */
  onCard?: boolean;
}) {
  const ink = useInk();
  const { t } = useLocale();
  const [typed, setTyped] = useState("");
  const text = value ?? typed;
  const change = (next: string) => {
    setTyped(next);
    onChange(next);
  };
  const glyph = (
    <SymbolView
      accessible={false}
      name="magnifyingglass"
      size={GLYPH}
      tintColor={ink.secondaryLabel}
    />
  );
  const side = {
    alignItems: "center",
    height: MIN_TARGET,
    justifyContent: "center",
    width: MIN_TARGET,
  } as const;
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: onCard ? ink.fill : ink.card,
        borderCurve: "continuous",
        borderRadius: radius.full,
        flexDirection: "row",
        minHeight: MIN_TARGET,
      }}
    >
      {onSubmit ? (
        <PressableFeedback
          accessibilityLabel={label}
          accessibilityRole="button"
          disabled={disabled}
          feedback="opacity"
          onPress={onSubmit}
          style={side}
        >
          {glyph}
        </PressableFeedback>
      ) : (
        <View style={side}>{glyph}</View>
      )}
      <InkTextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        editable={!disabled}
        onChangeText={change}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={ink.secondaryLabel}
        returnKeyType="search"
        style={{
          ...type.body,
          color: ink.label,
          flex: 1,
          lineHeight: undefined,
          minHeight: MIN_TARGET,
          paddingRight: text ? 0 : space.lg,
        }}
        value={text}
      />
      {text && !disabled ? (
        <PressableFeedback
          accessibilityLabel={t("clear")}
          accessibilityRole="button"
          feedback="opacity"
          onPress={() => change("")}
          style={side}
        >
          <SymbolView
            accessible={false}
            name="xmark.circle.fill"
            size={GLYPH}
            tintColor={ink.secondaryLabel}
          />
        </PressableFeedback>
      ) : null}
    </View>
  );
}
