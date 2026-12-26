import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, radius, type } from "@/theme";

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

export function DetailRow({
  icon,
  label,
  value,
  valueNode,
  trailing,
  dimmed = false,
}: {
  icon: SymbolViewProps["name"];
  label?: string;
  value: string;
  /** #934 */
  valueNode?: ReactNode;
  trailing?: ReactNode;
  dimmed?: boolean;
}) {
  const ink = useInk();
  const content = (
    <>
      <SymbolView accessible={false} name={icon} size={20} tintColor={ink.action} />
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
              lineHeight: 22,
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
    alignItems: "center" as const,
    flexDirection: "row" as const,
    gap: 16,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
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
