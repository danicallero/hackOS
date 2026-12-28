import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, space, type } from "@/theme";

/** A lock marks a choice that cannot be undone here. */
export function CheckRow({
  label,
  detail,
  selected,
  locked = false,
  disabled = false,
  busy = false,
  role = "button",
  leading,
  onPress,
}: {
  leading?: ReactNode;
  label: string;
  detail?: string;
  selected: boolean;
  locked?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** A form's question says how many answers it takes; a list of rows is a button, as in UIKit. */
  role?: "button" | "radio" | "checkbox";
  onPress?: () => void;
}) {
  const inert = locked || disabled;
  const ink = useInk();
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole={role}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={{
        ...(role === "button" ? { selected } : { checked: selected }),
        disabled: inert,
        busy,
      }}
      disabled={inert}
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 50,
        opacity: disabled && !selected ? 0.5 : 1,
        paddingHorizontal: space.lg,
        paddingVertical: space.row,
      }}
    >
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ ...type.body, color: ink.label }}>{label}</Text>
        {detail ? (
          <Text style={{ ...type.compact, color: ink.secondaryLabel }}>{detail}</Text>
        ) : null}
      </View>
      {busy ? (
        <AppActivityIndicator size="small" />
      ) : locked ? (
        <SymbolView name="lock.fill" tintColor={ink.secondaryLabel} size={15} accessible={false} />
      ) : selected ? (
        <SymbolView
          name="checkmark"
          tintColor={ink.scheme ? ink.label : colors.accent}
          size={17}
          weight="semibold"
          accessible={false}
        />
      ) : null}
    </PressableFeedback>
  );
}
