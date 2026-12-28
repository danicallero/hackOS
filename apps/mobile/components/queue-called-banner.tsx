import { Text, View } from "react-native";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { radius, space, type } from "@/theme";
import { colors } from "@/theme/colors";

/** H29, H31: the team staff called is waiting at this door. */
export function QueueCalledBanner({ room }: { room: { name: string; location?: string | null } }) {
  const { t } = useLocale();
  return (
    <View
      accessibilityRole="alert"
      style={{
        alignItems: "flex-start",
        backgroundColor: colors.warningSurface,
        borderCurve: "continuous",
        borderRadius: radius.control,
        flexDirection: "row",
        gap: space.sm,
        padding: space.md,
      }}
    >
      <SymbolView
        name="door.left.hand.closed"
        tintColor={colors.onWarningSurface}
        size={20}
        accessible={false}
      />
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={[type.subhead, { color: colors.onWarningSurface, fontWeight: "700" }]}>
          {t("teamDetailAtDoor", { room: room.name })}
        </Text>
        {room.location ? (
          <Text style={[type.subhead, { color: colors.onWarningSurface }]}>{room.location}</Text>
        ) : null}
      </View>
    </View>
  );
}
