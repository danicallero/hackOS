import { Link } from "expo-router";
import { type ReactNode, useEffect } from "react";
import { Text, View } from "react-native";
import { AlbumCount } from "@/components/album-count";
import { Logo } from "@/components/company-logo";
import { FavouriteStar } from "@/components/favourite-star";
import { useInk } from "@/components/form-ink";
import { EmptyState } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import type { SponsorCollection, SponsorCollectionItem } from "@/lib/diary-sponsors";
import { useLocale } from "@/lib/i18n";
import { seedCompanies } from "@/lib/profile-seed";
import { colors, radius, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const MIN_CELL = 100;
const MAX_COLUMNS = 6;
const GRID_GAP = 12;

/** #935. */
export function CompanyAlbum({ collection }: { collection: SponsorCollection }) {
  const { t } = useLocale();
  const readable = useParticipantLayout("grid");
  // A company's page opens on its logo and name (H44, #935), from memory only.
  useEffect(() => {
    seedCompanies(
      collection.items.map((item) => ({
        id: item.enterpriseId,
        name: item.name,
        logoUrl: item.logoUrl,
        logoNegativeUrl: item.logoNegativeUrl,
      })),
    );
  }, [collection.items]);
  if (collection.items.length === 0) {
    return (
      <EmptyState
        icon="building.2"
        art="stand"
        title={t("diaryCompaniesEmpty")}
        description={t("diaryCompaniesEmptyDescription")}
      />
    );
  }
  // At least MIN_CELL per badge inside the column; badges shrink on narrow phones.
  const columns = readable.columns(MIN_CELL, GRID_GAP, MAX_COLUMNS);
  const cell = readable.tile(columns, GRID_GAP);
  const size = Math.max(64, Math.min(88, Math.floor(cell) - 12));
  return (
    <View style={{ gap: 20 }}>
      <AlbumCount collected={collection.collected} total={collection.total} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 20 }}>
        {collection.items.map((item) => (
          <View key={item.enterpriseId} style={{ width: `${100 / columns}%` }}>
            <CompanyBadge item={item} size={size} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** #935. */
export function Medallion({
  item,
  size,
  collected,
  art,
}: {
  item: SponsorCollectionItem;
  size: number;
  collected: boolean;
  art?: ReactNode;
}) {
  return (
    <View style={{ height: size, width: size }}>
      <Logo profile={item} size={size} flat muted={!collected} art={art} />
      {collected && item.entry?.starred ? (
        <View
          style={{
            alignItems: "center",
            backgroundColor: colors.surface,
            borderRadius: radius.full,
            boxShadow: "0 1px 4px rgba(0,0,0,0.18)",
            height: 26,
            justifyContent: "center",
            position: "absolute",
            right: -2,
            top: -2,
            width: 26,
          }}
        >
          <FavouriteStar on size={16} />
        </View>
      ) : null}
    </View>
  );
}

function CompanyBadge({ item, size }: { item: SponsorCollectionItem; size: number }) {
  const { t } = useLocale();
  const ink = useInk();
  const collected = item.entry !== null;

  const content = (
    <View style={{ alignItems: "center", gap: 8 }}>
      <Link.AppleZoom>
        <View collapsable={false} style={{ height: size, width: size }}>
          <Medallion item={item} size={size} collected={collected} />
        </View>
      </Link.AppleZoom>
      <Text
        numberOfLines={2}
        style={{
          color: collected ? ink.label : ink.secondaryLabel,
          fontSize: type.footnote.fontSize,
          fontWeight: collected ? "600" : "500",
          lineHeight: type.footnote.lineHeight,
          textAlign: "center",
        }}
      >
        {item.name}
      </Text>
    </View>
  );

  return (
    <Link href={`/companies/${item.enterpriseId}`} asChild>
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={collected ? item.name : t("diaryCompanyLocked", { name: item.name })}
      >
        {content}
      </PressableFeedback>
    </Link>
  );
}
