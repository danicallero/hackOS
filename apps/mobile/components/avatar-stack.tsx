import { Text, View } from "react-native";
import { PersonAvatar } from "@/components/person-avatar";
import { colors, radius, space, type } from "@/theme";

export interface StackPerson {
  userId: number;
  name: string | null;
  photoUrl: string | null;
}

const SIZE = 24;
const OVERLAP = space.sm;

/** H55: overlapping faces. */
export function AvatarStack({
  people,
  label,
  caption,
  max = 4,
}: {
  people: StackPerson[];
  label: string;
  /** Written after the faces instead of the count of those left out. */
  caption?: string;
  max?: number;
}) {
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  const written = caption ?? (more > 0 ? `+${more}` : "");
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}
    >
      <View style={{ flexDirection: "row" }}>
        {shown.map((person, index) => (
          <View
            key={person.userId}
            style={{
              borderColor: colors.background,
              borderRadius: radius.full,
              borderWidth: 2,
              marginLeft: index === 0 ? 0 : -OVERLAP,
            }}
          >
            <PersonAvatar
              userId={person.userId}
              size={SIZE}
              name={person.name}
              uri={person.photoUrl}
            />
          </View>
        ))}
      </View>
      {written ? (
        <Text style={[type.footnote, { color: colors.washSecondaryLabel, flexShrink: 1 }]}>
          {written}
        </Text>
      ) : null}
    </View>
  );
}
