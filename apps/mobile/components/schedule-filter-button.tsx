import { FilterMenu, type FilterMenuProps } from "@/components/filter-menu";
import { useLocale } from "@/lib/i18n";
import { scheduleTypeLabel } from "@/lib/schedule";

/** Schedule kind multi-select in the persistent filter menu (H59). */
export function useScheduleFilterMenu({
  kinds,
  selectedKinds,
  onToggleKind,
  onClear,
}: {
  kinds: string[];
  selectedKinds: string[];
  onToggleKind: (kind: string) => void;
  onClear: () => void;
}) {
  const { t } = useLocale();
  const active = selectedKinds.length > 0;
  const items: FilterMenuProps["items"] = kinds.map((kind) => ({
    id: `kind:${kind}`,
    label: scheduleTypeLabel(kind, t),
    selected: selectedKinds.includes(kind),
    section: t("scheduleFilterKind"),
  }));
  if (active) {
    items.push({ id: "clear", label: t("scheduleFilterClear"), selected: false });
  }

  return {
    accessibilityLabel: t("scheduleFilter"),
    active,
    items,
    onSelect: (id: string) => {
      if (id === "clear") onClear();
      else if (id.startsWith("kind:")) onToggleKind(id.slice(5));
    },
  };
}

/** The same filter as a component, for screens that render it as a plain child. */
export function ScheduleFilterButton(props: Parameters<typeof useScheduleFilterMenu>[0]) {
  return <FilterMenu {...useScheduleFilterMenu(props)} />;
}
