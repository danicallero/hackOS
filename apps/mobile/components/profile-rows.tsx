import type { AvatarRowItem } from "@/components/avatar-row";
import { PageRow, RowList } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { UserAvatar } from "@/components/user-avatar";
import { MIN_TARGET, space } from "@/theme";

/**
 * H48: people or companies as rows opening their profile. `compact` is the byline under a title.
 */
export function ProfileRows({
  items,
  kind = "person",
  compact = false,
}: {
  /** An entry without `href` has no profile to open. */
  items: (Omit<AvatarRowItem, "href"> & Partial<Pick<AvatarRowItem, "href">>)[];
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
