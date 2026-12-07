import { Link } from "expo-router";
import { Text, View } from "react-native";
import type { AvatarRowItem } from "@/components/avatar-row";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { UserAvatar } from "@/components/user-avatar";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

/**
 * H48: people or companies as a list, one line each, opening their profile with the avatar
 * zooming into it. `compact` is the byline under a title.
 */
export function ProfileRows({
  items,
  kind = "person",
  compact = false,
}: {
  items: AvatarRowItem[];
  kind?: "person" | "sponsor";
  compact?: boolean;
}) {
  const size = compact ? space.xxl : MIN_TARGET;
  return (
    <View>
      {items.map((item, index) => (
        <Link key={item.key} href={item.href} asChild>
          <PressableFeedback
            feedback="opacity"
            accessibilityRole="button"
            accessibilityLabel={[item.name, item.subtitle].filter(Boolean).join(", ")}
            style={{
              alignItems: "center",
              borderTopColor: colors.separator,
              borderTopWidth: index > 0 ? 0.5 : 0,
              flexDirection: "row",
              gap: compact ? space.sm : space.md,
              minHeight: MIN_TARGET,
              paddingVertical: compact ? 0 : space.sm,
            }}
          >
            <Link.AppleZoom>
              <View collapsable={false}>
                {kind === "person" ? (
                  <UserAvatar
                    userId={item.userId}
                    name={item.firstName ?? item.name}
                    surname={item.surname}
                    image={item.uri}
                    size={size}
                  />
                ) : (
                  <PersonAvatar size={size} name={item.name} uri={item.uri} kind={kind} />
                )}
              </View>
            </Link.AppleZoom>
            <View style={{ flex: compact ? undefined : 1, flexShrink: 1, gap: space.hair }}>
              <Text
                numberOfLines={1}
                style={[noTextShadow, compact ? type.subhead : type.body, { color: colors.label }]}
              >
                {item.name}
              </Text>
              {item.subtitle ? (
                <Text
                  numberOfLines={1}
                  style={[noTextShadow, type.footnote, { color: colors.secondaryLabel }]}
                >
                  {item.subtitle}
                </Text>
              ) : null}
            </View>
            <SymbolView
              accessible={false}
              name="chevron.right"
              size={compact ? 12 : 14}
              tintColor={colors.tertiaryLabel}
            />
          </PressableFeedback>
        </Link>
      ))}
    </View>
  );
}
