import { Text, View } from "react-native";
import { PersonAvatar } from "@/components/person-avatar";
import { colors, space, type } from "@/theme";

export interface StackPerson {
  userId: number;
  name: string;
  photoUrl: string | null;
}

const SIZE = 24;
const OVERLAP = 8;

/** Several people at a glance: overlapped avatars, then how many more there are. */
export function AvatarStack({ people, max = 4 }: { people: StackPerson[]; max?: number }) {
  if (people.length < 2) return null;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <View
      accessible
      accessibilityLabel={people.map((person) => person.name).join(", ")}
      style={{ alignItems: "center", flexDirection: "row" }}
    >
      {shown.map((person, index) => (
        <View
          key={person.userId}
          style={{
            borderColor: colors.background,
            borderRadius: SIZE,
            borderWidth: 2,
            marginLeft: index === 0 ? 0 : -OVERLAP,
          }}
        >
          <PersonAvatar
            userId={person.userId}
            size={SIZE}
            name={person.name}
            uri={person.photoUrl ?? `/api/users/${person.userId}/photo`}
          />
        </View>
      ))}
      {more > 0 ? (
        <Text style={{ ...type.footnote, color: colors.secondaryLabel, marginLeft: space.xs }}>
          {`+${more}`}
        </Text>
      ) : null}
    </View>
  );
}
