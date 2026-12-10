import { FilterMenu, type FilterMenuProps } from "@/components/filter-menu";
import { useLocale } from "@/lib/i18n";
import { activityKindSymbol, scheduleTypeLabel } from "@/lib/schedule";
import type { ScheduleListPrefs, ScheduleSort } from "@/lib/schedule-list-prefs";

const SORT_FIELDS = [
  ["time", "scheduleSortTime", "clock"],
  ["title", "scheduleSortTitle", "textformat"],
] as const;
const SORT_DIRECTIONS = [
  ["asc", "peopleSortAsc", "arrow.up"],
  ["desc", "peopleSortDesc", "arrow.down"],
] as const;

/** Sort and filter of the schedule in the persistent filter menu (H59). */
export function useScheduleFilterMenu({
  kinds,
  prefs,
  onChange,
  showScannable,
}: {
  kinds: string[];
  prefs: ScheduleListPrefs;
  onChange: (patch: Partial<ScheduleListPrefs>) => void;
  showScannable: boolean;
}) {
  const { t } = useLocale();
  const filtering = prefs.kinds.length > 0 || prefs.scannableOnly;
  const active = filtering || prefs.sort !== "time:asc";
  const items: FilterMenuProps["items"] = [
    ...SORT_FIELDS.flatMap(([field, fieldKey, fieldIcon]) =>
      SORT_DIRECTIONS.map(([direction, directionKey, icon]) => ({
        id: `sort:${field}:${direction}`,
        label: t(directionKey),
        icon,
        section: t("helpSort"),
        submenu: t(fieldKey),
        submenuIcon: prefs.sort.startsWith(field)
          ? SORT_DIRECTIONS.find(([value]) => prefs.sort.endsWith(value))?.[2]
          : fieldIcon,
        closes: true,
        selected: prefs.sort === `${field}:${direction}`,
      })),
    ),
    {
      id: "all",
      label: t("helpFilterAll"),
      icon: "square.grid.2x2",
      section: t("scheduleFilter"),
      selected: !filtering,
    },
    ...(showScannable
      ? [
          {
            id: "scannable",
            label: t("scheduleFilterScannable"),
            icon: "wave.3.right" as const,
            section: t("scheduleFilter"),
            selected: prefs.scannableOnly,
          },
        ]
      : []),
    ...kinds.map((kind) => ({
      id: `kind:${kind}`,
      label: scheduleTypeLabel(kind, t),
      icon: activityKindSymbol(kind),
      section: t("scheduleFilter"),
      submenu: t("scheduleFilterKind"),
      submenuIcon: "tag" as const,
      marksSelection: true,
      selected: prefs.kinds.includes(kind),
    })),
  ];

  return {
    accessibilityLabel: t("scheduleFilter"),
    active,
    items,
    onSelect: (id: string) => {
      if (id === "all") onChange({ kinds: [], scannableOnly: false });
      else if (id === "scannable") onChange({ scannableOnly: !prefs.scannableOnly });
      else if (id.startsWith("sort:")) onChange({ sort: id.slice(5) as ScheduleSort });
      else if (id.startsWith("kind:")) {
        const kind = id.slice(5);
        onChange({
          kinds: prefs.kinds.includes(kind)
            ? prefs.kinds.filter((value) => value !== kind)
            : [...prefs.kinds, kind],
        });
      }
    },
  };
}

/** The same filter as a component, for screens that render it as a plain child. */
export function ScheduleFilterButton(props: Parameters<typeof useScheduleFilterMenu>[0]) {
  return <FilterMenu {...useScheduleFilterMenu(props)} />;
}
