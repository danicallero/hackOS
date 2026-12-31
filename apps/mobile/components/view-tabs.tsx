import { ScrollView, Text } from "react-native";
import { PressableFeedback } from "@/components/pressable-feedback";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

/** A few fixed views of one list, each with how many it holds. They scroll when they do not fit. */
export function ViewTabs<T extends string>({
  views,
  selected,
  onSelect,
}: {
  views: { id: T; label: string; count: number }[];
  selected: T;
  onSelect: (id: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      accessibilityRole="tablist"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}
      style={{ flexGrow: 0, marginHorizontal: -space.lg }}
    >
      {views.map(({ id, label, count }) => {
        const chosen = id === selected;
        const ink = chosen ? colors.primaryActionText : colors.label;
        return (
          <PressableFeedback
            key={id}
            accessibilityLabel={`${label}, ${count}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: chosen }}
            focusRadius={radius.full}
            haptic="selection"
            onPress={() => onSelect(id)}
            style={{
              alignItems: "center",
              backgroundColor: chosen ? colors.primaryAction : colors.quietAction,
              borderRadius: radius.full,
              justifyContent: "center",
              minHeight: MIN_TARGET,
              paddingHorizontal: space.lg,
            }}
          >
            <Text style={{ ...type.subhead, color: ink, fontWeight: "600" }}>
              {label}
              <Text
                style={{ fontVariant: ["tabular-nums"], fontWeight: "400" }}
              >{`  ${count}`}</Text>
            </Text>
          </PressableFeedback>
        );
      })}
    </ScrollView>
  );
}
