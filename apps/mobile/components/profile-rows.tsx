import type { Href } from "expo-router";
import { PageRow, RowList } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { UserAvatar } from "@/components/user-avatar";
import { MIN_TARGET, space } from "@/theme";

export interface ProfileRowItem {
  key: string;
  userId?: number;
  name: string;
  firstName?: string;
  surname?: string | null;
  uri: string | null;
  subtitle?: string | null;
  href?: Href;
}

/** H48 */
export function ProfileRows({
  items,
  kind = "person",
  compact = false,
}: {
  items: ProfileRowItem[];
  kind?: "person" | "sponsor";
  compact?: boolean;
}) {
  const size = compact ? space.xxl : MIN_TARGET;
  return (
    <RowList>
      {items.map((item) => (
        <PageRow
          key={item.key}
          compact={compact}
          title={item.name}
          subtitle={item.subtitle}
          href={item.href}
          leading={
            kind === "person" ? (
              <UserAvatar
                userId={item.userId}
                name={item.firstName ?? item.name}
                surname={item.surname}
                image={item.uri}
                size={size}
              />
            ) : (
              <PersonAvatar size={size} name={item.name} uri={item.uri} kind={kind} />
            )
          }
        />
      ))}
    </RowList>
  );
}
