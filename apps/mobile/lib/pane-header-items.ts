import type { ColorValue } from "react-native";
import { FILTER_SYMBOL, filterShape, singleFilterLabel } from "@/lib/filter-shape";
import type { SymbolName } from "@/lib/symbol-names";
import { colors } from "@/theme/colors";

/**
 * Native bar-item descriptors for the header of a pane's own navigation stack (H22-H26, H55). On
 * iOS 26 each maps to a real UIBarButtonItem, so it gets the system's hover, pressed state and
 * glass; a custom RN view in the bar gets none of those. Single-pane routes use the same
 * presentation helpers, so the status symbol and the filter rows cannot diverge between layouts.
 * The Activities pane uses these builders too.
 */
interface Icon {
  type: "sfSymbol";
  name: SymbolName;
}

export interface PaneBarButton {
  type: "button";
  label: string;
  accessibilityLabel: string;
  /** Omitted when the label is shown: a bar item draws its title or its symbol, not both. */
  icon?: Icon;
  tintColor?: ColorValue;
  /** A native bar-item badge (iOS 26+). */
  badge?: QueueBadge;
  /** The one key action of the bar. */
  variant?: "prominent";
  /** It is a switch, and it is on. */
  selected?: boolean;
  onPress: () => void;
}

export interface PaneBarMenuAction {
  type: "action";
  label: string;
  icon?: Icon;
  state: "on" | "off";
  keepsMenuPresented?: true;
  onPress: () => void;
}

export interface PaneBarSubmenu {
  type: "submenu";
  label: string;
  icon?: Icon;
  inline?: boolean;
  /** `medium` draws its rows side by side, the name under the symbol. Read by our patches. */
  elementSize?: "medium";
  items: Array<PaneBarMenuAction | PaneBarSubmenu>;
}

export interface PaneBarMenu {
  type: "menu";
  label: string;
  accessibilityLabel: string;
  icon: Icon;
  tintColor?: ColorValue;
  menu: { items: Array<PaneBarMenuAction | PaneBarSubmenu> };
}

export interface PaneBarSpacing {
  type: "spacing";
  spacing: number;
}

export type PaneBarItem = PaneBarButton | PaneBarMenu | PaneBarSpacing;

/** Space between neighboring trailing actions, so each stays its own glass circle. */
export const PANE_BAR_ITEM_GAP = 8;

/** The sync button keeps one symbol; its badge carries the queue state. */
export const QUEUE_STATUS_SYMBOL = "arrow.triangle.2.circlepath";

export interface QueueBadge {
  value: string;
  style: { backgroundColor: ColorValue; color: ColorValue };
}

type QueueHealth = { needsAttention: boolean; saved: number };

/**
 * The sync button's badge: `!` while a scan was rejected or this device cannot save them, else the
 * number of scans saved on this device and not yet confirmed, else none.
 */
export function queueStatusBadge(health: QueueHealth): QueueBadge | null {
  if (health.needsAttention) {
    return { value: "!", style: { backgroundColor: colors.destructive, color: colors.onBadge } };
  }
  if (health.saved > 0) {
    return {
      value: health.saved > 99 ? "99+" : String(health.saved),
      style: { backgroundColor: colors.warning, color: colors.onBadge },
    };
  }
  return null;
}

/** A pane at least this wide shows the status with its label; narrower ones show the symbol only. */
export const STATUS_LABEL_MIN_PANE_WIDTH = 420;

export function statusShowsLabel(paneWidth: number, accessibilityText: boolean): boolean {
  return !accessibilityText && paneWidth >= STATUS_LABEL_MIN_PANE_WIDTH;
}

export function queueStatusBarItem({
  health,
  label,
  onPress,
  showLabel = false,
}: {
  health: QueueHealth;
  label: string;
  onPress: () => void;
  showLabel?: boolean;
}): PaneBarButton {
  const badge = queueStatusBadge(health);
  return {
    type: "button",
    label,
    accessibilityLabel: label,
    ...(showLabel ? {} : { icon: { type: "sfSymbol" as const, name: QUEUE_STATUS_SYMBOL } }),
    ...(badge ? { badge } : {}),
    onPress,
  };
}

export interface FilterRow {
  id: string;
  label: string;
  icon?: SymbolName;
  selected: boolean;
  section?: string;
  choice?: boolean;
  submenu?: string;
  submenuIcon?: SymbolName;
  marksSelection?: boolean;
  closes?: boolean;
}

/** Rows sharing a section become an inline section; rows sharing a submenu name fold into one dropdown. */
function filterMenuItems(
  rows: FilterRow[],
  onSelect: (id: string) => void,
): Array<PaneBarMenuAction | PaneBarSubmenu> {
  const action = (row: FilterRow): PaneBarMenuAction => ({
    type: "action",
    label: row.label,
    ...(row.icon ? { icon: { type: "sfSymbol" as const, name: row.icon } } : {}),
    state: row.selected ? "on" : "off",
    ...(row.closes ? {} : { keepsMenuPresented: true as const }),
    onPress: () => onSelect(row.id),
  });
  const names = [...new Set(rows.flatMap((row) => (row.submenu ? [row.submenu] : [])))];
  return [
    ...rows.filter((row) => !row.submenu).map(action),
    ...names.map((name): PaneBarSubmenu => {
      const own = rows.filter((row) => row.submenu === name);
      const icon = own.some((row) => row.marksSelection && row.selected)
        ? "checkmark"
        : own.find((row) => row.submenuIcon)?.submenuIcon;
      return {
        type: "submenu",
        label: name,
        ...(icon ? { icon: { type: "sfSymbol" as const, name: icon } } : {}),
        items: own.map(action),
      };
    }),
  ];
}

interface BarFilter {
  accessibilityLabel: string;
  active: boolean;
  onSelect: (id: string) => void;
  items: FilterRow[];
}

/** The filter menu: sections, choices and dropdowns, kept open between selections. */
export function filterMenuBarItem({
  accessibilityLabel,
  active,
  onSelect,
  items: rows,
}: BarFilter): PaneBarMenu {
  const titles = [...new Set(rows.flatMap((row) => (row.section ? [row.section] : [])))];
  const loose = filterMenuItems(
    rows.filter((row) => !row.section),
    onSelect,
  );
  const sections = titles.map((title) => {
    const own = rows.filter((row) => row.section === title);
    return { title, choice: own.every((row) => row.choice), items: filterMenuItems(own, onSelect) };
  });
  return {
    type: "menu",
    label: accessibilityLabel,
    accessibilityLabel,
    icon: { type: "sfSymbol", name: FILTER_SYMBOL },
    ...(active ? { tintColor: colors.accent } : {}),
    menu: {
      items: [
        // As in Photos: how the list is drawn comes first, as wide buttons without a title.
        ...sections
          .filter(({ choice }) => choice)
          .map(
            ({ items }): PaneBarSubmenu => ({
              type: "submenu",
              label: "",
              inline: true,
              elementSize: "medium",
              items,
            }),
          ),
        ...loose,
        ...sections
          .filter(({ choice }) => !choice)
          .map(
            ({ title, items }): PaneBarSubmenu => ({
              type: "submenu",
              label: title,
              inline: true,
              items,
            }),
          ),
      ],
    },
  };
}

/** The filter of a bar as `FilterMenu` draws it: a menu, one button for one option, or nothing. */
export function filterBarItems(filter: BarFilter): Array<PaneBarButton | PaneBarMenu> {
  const shape = filterShape(filter);
  if (shape === "none") return [];
  if (shape === "menu") return [filterMenuBarItem(filter)];
  const label = singleFilterLabel(filter, shape);
  return [
    {
      type: "button",
      label,
      accessibilityLabel: label,
      icon: { type: "sfSymbol", name: FILTER_SYMBOL },
      selected: shape.selected,
      ...(shape.selected ? { tintColor: colors.accent } : {}),
      onPress: () => filter.onSelect(shape.id),
    },
  ];
}

/** Puts a gap between neighboring actions so iOS 26 draws a separate glass circle for each. */
export function withBarGaps(items: Array<PaneBarButton | PaneBarMenu>): PaneBarItem[] {
  return items.flatMap((item, index) => [
    ...(index > 0 ? [{ type: "spacing" as const, spacing: PANE_BAR_ITEM_GAP }] : []),
    item,
  ]);
}
