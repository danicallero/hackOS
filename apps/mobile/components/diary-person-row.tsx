import { type Href, Link } from "expo-router";
import { Text, useWindowDimensions, View } from "react-native";
import { MenuView } from "@/components/app-menu";
import { FavouriteStar } from "@/components/favourite-star";
import { MenuTriggerIcon } from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useLocale } from "@/lib/i18n";
import { colors, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

export const PERSON_ROW_TEXT_INSET = 76;
/** Star + menu; a row with only the menu needs one target. */
const TRAILING_WIDTH = 92;
const MENU_ONLY_WIDTH = 44;

/**
 * #935. Trailing controls are siblings layered over the row: a native menu inside a Pressable would
 * bubble its tap.
 */
export function DiaryPersonRow({
  name,
  userId,
  photoUrl,
  headline,
  detail,
  starred,
  busy,
  available = true,
  href,
  beginNavigation,
  onToggleStar,
  onEditNote,
  onRemove,
  testID,
}: {
  name: string;
  userId?: number;
  photoUrl: string | null;
  headline?: string | null;
  detail?: string | null;
  starred: boolean;
  busy: boolean;
  available?: boolean;
  href?: Href;
  beginNavigation: () => boolean;
  onToggleStar?: () => void;
  onEditNote?: () => void;
  onRemove?: () => void;
  testID?: string;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  const lines = [headline, detail].filter(Boolean) as string[];
  const trailingWidth = onToggleStar ? TRAILING_WIDTH : MENU_ONLY_WIDTH;
  const body = (
    <>
      {href ? (
        <Link.AppleZoom>
          <View>
            <PersonAvatar userId={userId} size={48} name={available ? name : null} uri={photoUrl} />
          </View>
        </Link.AppleZoom>
      ) : (
        <PersonAvatar userId={userId} size={48} name={available ? name : null} uri={photoUrl} />
      )}
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text
          numberOfLines={accessibilityText ? undefined : 1}
          style={{
            color: available ? colors.label : colors.secondaryLabel,
            fontSize: type.body.fontSize,
            fontWeight: available ? "600" : "400",
          }}
        >
          {name}
        </Text>
        {headline ? (
          <Text
            numberOfLines={1}
            style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
          >
            {headline}
          </Text>
        ) : null}
        {detail ? (
          <Text
            numberOfLines={1}
            style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
          >
            {detail}
          </Text>
        ) : null}
      </View>
    </>
  );
  const rowStyle = {
    alignItems: "center" as const,
    flexDirection: "row" as const,
    gap: 12,
    minHeight: 72,
    paddingLeft: 16,
    paddingRight: trailingWidth + 4,
    paddingVertical: 10,
  };

  return (
    <View testID={testID} style={{ position: "relative" }}>
      {href ? (
        <Link
          href={href}
          asChild
          onPress={(event) => {
            if (!beginNavigation()) event.preventDefault();
          }}
        >
          <PressableFeedback
            feedback="row"
            accessibilityRole="button"
            accessibilityLabel={[name, ...lines].join(", ")}
            style={rowStyle}
          >
            {body}
          </PressableFeedback>
        </Link>
      ) : (
        <View accessible accessibilityLabel={name} style={rowStyle}>
          {body}
        </View>
      )}
      <View
        pointerEvents="box-none"
        style={{
          alignItems: "center",
          bottom: 0,
          flexDirection: "row",
          justifyContent: "flex-end",
          position: "absolute",
          right: 6,
          top: 0,
          width: trailingWidth,
        }}
      >
        {onToggleStar ? (
          <PressableFeedback
            feedback="opacity"
            accessibilityRole="button"
            accessibilityLabel={`${t(starred ? "diaryUnfavourite" : "diaryFavourite")}, ${name}`}
            accessibilityState={{ disabled: busy, selected: starred }}
            disabled={busy}
            hitSlop={4}
            onPress={onToggleStar}
            style={{ alignItems: "center", height: 44, justifyContent: "center", width: 44 }}
          >
            <FavouriteStar on={starred} />
          </PressableFeedback>
        ) : null}
        <MenuView
          accessibilityLabel={`${t("diaryEntryOptions")}, ${name}`}
          shouldOpenOnLongPress={false}
          actions={[
            ...(onEditNote
              ? [
                  {
                    id: "note",
                    title: t("diaryNote"),
                    image: "pencil" as const,
                    attributes: { disabled: busy },
                  },
                ]
              : []),
            {
              id: "remove",
              title: t("diaryRemoveFromDiary"),
              image: "trash" as const,
              attributes: { destructive: true, disabled: busy },
            },
          ]}
          onPressAction={({ nativeEvent }) => {
            if (busy) return;
            if (nativeEvent.event === "note") onEditNote?.();
            if (nativeEvent.event === "remove") onRemove?.();
          }}
        >
          <MenuTriggerIcon
            icon="ellipsis"
            accessibilityLabel={`${t("diaryEntryOptions")}, ${name}`}
            tintColor={colors.accent}
            disabled={busy}
            iconSize={18}
            weight="regular"
          />
        </MenuView>
      </View>
    </View>
  );
}
