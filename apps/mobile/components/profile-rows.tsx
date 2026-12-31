import type { Href } from "expo-router";
import type { ReactNode } from "react";
import type { ColorValue } from "react-native";
import { Logo } from "@/components/company-logo";
import { PageRow, RowList } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { MIN_TARGET, space } from "@/theme";

/** One size of face and logo in every list of people or companies (H55). */
export const PERSON_PHOTO = MIN_TARGET;
/** Where the name starts in a row inside a card, for the separator. */
export const PERSON_TEXT_INSET = space.lg + PERSON_PHOTO + space.md;

export interface ProfileRowItem {
  key: string;
  userId?: number;
  name: string;
  uri: string | null;
  subtitle?: string | null;
  href?: Href;
}

/** H48 */
export function ProfileRow({
  item,
  kind = "person",
  compact = false,
  inset,
  selectable,
  trailing,
  trailingLabel,
  subtitleColor,
  onPress,
}: {
  item: Omit<ProfileRowItem, "key">;
  kind?: "person" | "company";
  compact?: boolean;
  inset?: boolean;
  selectable?: boolean;
  trailing?: ReactNode;
  trailingLabel?: string;
  subtitleColor?: ColorValue;
  onPress?: () => void;
}) {
  const size = compact ? space.xxl : PERSON_PHOTO;
  return (
    <PageRow
      compact={compact}
      inset={inset}
      selectable={selectable}
      trailing={trailing}
      trailingLabel={trailingLabel}
      title={item.name}
      subtitle={item.subtitle}
      subtitleColor={subtitleColor}
      href={item.href}
      onPress={onPress}
      leading={
        kind === "person" ? (
          <PersonAvatar userId={item.userId} size={size} name={item.name} uri={item.uri} />
        ) : (
          <Logo profile={{ logoUrl: item.uri }} size={size} />
        )
      }
    />
  );
}

export function ProfileRows({
  items,
  kind,
  compact,
}: {
  items: ProfileRowItem[];
  kind?: "person" | "company";
  compact?: boolean;
}) {
  return (
    <RowList>
      {items.map((item) => (
        <ProfileRow key={item.key} item={item} kind={kind} compact={compact} />
      ))}
    </RowList>
  );
}
