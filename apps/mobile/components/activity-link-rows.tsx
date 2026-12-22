import { type LocalizedPlace, resolveLocation } from "@hackos/shared/localized-text";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { PageRow, PageSection, RowList } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { MIN_TARGET, type } from "@/theme";
import { colors } from "@/theme/colors";

export interface ActivityLink extends LocalizedPlace {
  id: number;
  title: string;
  /** `apiFetch` hands dates over as `Date` objects. */
  startsAt: string | Date;
  /** Absent from older servers. */
  endsAt?: string | Date;
}

const SHOWN = 3;

/** H59. */
export function ActivityLinkSection({ title, items }: { title: string; items: ActivityLink[] }) {
  const router = useRouter();
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const now = Date.now();
  const startOf = (item: ActivityLink) => new Date(item.startsAt).getTime();
  const endOf = (item: ActivityLink) => new Date(item.endsAt ?? item.startsAt).getTime();
  const ahead = items.filter((item) => endOf(item) > now).sort((a, b) => startOf(a) - startOf(b));
  const over = items.filter((item) => endOf(item) <= now).sort((a, b) => startOf(b) - startOf(a));
  const row = (item: ActivityLink, inSheet: boolean) => {
    const live = endOf(item) > now && startOf(item) <= now;
    const when = formatEventTime(
      item.startsAt,
      language,
      { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
      zone,
    );
    return (
      <PageRow
        key={item.id}
        title={item.title}
        subtitle={[live ? t("scheduleLiveLabel") : null, when, resolveLocation(item, language)]
          .filter(Boolean)
          .join(", ")}
        subtitleColor={live ? colors.destructive : undefined}
        onPress={() => {
          // The sheet goes first, so the detail is not pushed over it.
          if (inSheet) router.back();
          router.push(`/schedule/${item.id}`);
        }}
      />
    );
  };
  const ordered = [...ahead, ...over];
  return (
    <>
      <PageSection title={title}>
        {ordered.slice(0, SHOWN).map((item) => row(item, false))}
        {ordered.length > SHOWN ? (
          <PressableFeedback
            feedback="opacity"
            accessibilityRole="button"
            onPress={() => setAll(true)}
            style={{ justifyContent: "center", minHeight: MIN_TARGET }}
          >
            <Text style={{ ...type.body, color: colors.primaryAction }}>{t("listSeeAll")}</Text>
          </PressableFeedback>
        ) : null}
      </PageSection>
      {all ? (
        <TitledGlassSheet title={title} onClose={() => setAll(false)}>
          <RowList>{ordered.map((item) => row(item, true))}</RowList>
        </TitledGlassSheet>
      ) : null}
    </>
  );
}
