import { useNavigation } from "expo-router";
import Stack from "expo-router/stack";
import { type ReactElement, type RefObject, useLayoutEffect } from "react";
import { type ColorValue, View } from "react-native";
import { MenuPopover, useMenuPopover } from "@/components/app-menu";
import { FilterMenu } from "@/components/filter-menu";
import type { FilterMenuProps } from "@/components/filter-menu-props";
import { GlassIconButton } from "@/components/glass-icon-button";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import type { SymbolViewProps } from "@/components/symbol";
import { FILTER_SYMBOL, filterShape, singleFilterLabel } from "@/lib/filter-shape";
import {
  filterMenuBarItem,
  type PaneBarMenuAction,
  type PaneBarSubmenu,
  type QueueBadge,
} from "@/lib/pane-header-items";
import { colors, space } from "@/theme";

export type HeaderIcon = Extract<SymbolViewProps["name"], string>;

export interface HeaderButton {
  icon: HeaderIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Its work is running: it cannot be pressed again. */
  busy?: boolean;
  prominent?: boolean;
  selected?: boolean;
  tint?: ColorValue;
  badge?: string | QueueBadge;
  /** Its own circle, not one capsule with its neighbours. */
  separate?: boolean;
  /** Measured by a hint or a card that opens from the button; native bar items have no view. */
  anchor?: RefObject<View | null>;
}

export interface HeaderMenu {
  icon: HeaderIcon;
  label: string;
  /** Drawn in place of the icon on a glass bar. */
  text?: string;
  disabled?: boolean;
  prominent?: boolean;
  menu: { id: string; title: string; icon?: HeaderIcon; onPress: () => void }[];
}

/** A native menu on a glass bar, where iOS 27 folds what does not fit into a menu of its own. */
export interface HeaderFilter {
  filter: Pick<FilterMenuProps, "accessibilityLabel" | "active" | "items" | "onSelect">;
}

/** iOS cannot put it in the bar's overflow menu: a control that does not fit is lost (#1989, #1997). */
export interface HeaderControl {
  id: string;
  control: ReactElement;
}

export type HeaderAction =
  | HeaderButton
  | HeaderMenu
  | HeaderFilter
  | HeaderControl
  | "gap"
  | false
  | null
  | undefined;

type ShownAction = Exclude<HeaderAction, false | null | undefined>;

/** H55: a filter with a single option is that option's button, and with none it is not there. */
function filterAction(action: HeaderFilter): HeaderFilter | HeaderButton | null {
  const { filter } = action;
  const shape = filterShape(filter);
  if (shape === "none") return null;
  if (shape === "menu") return action;
  return {
    icon: FILTER_SYMBOL,
    label: singleFilterLabel(filter, shape),
    selected: shape.selected,
    tint: shape.selected ? colors.accent : undefined,
    onPress: () => filter.onSelect(shape.id),
  };
}

export function shownActions(actions: HeaderAction[] = []): ShownAction[] {
  return actions
    .map((action) =>
      action && typeof action === "object" && "filter" in action ? filterAction(action) : action,
    )
    .filter((action): action is ShownAction => Boolean(action));
}

function filterRow(row: PaneBarMenuAction | PaneBarSubmenu, index: number): ReactElement {
  if (row.type === "action")
    return (
      <Stack.Toolbar.MenuAction
        key={`${row.label}-${index}`}
        icon={row.icon?.name}
        isOn={row.state === "on"}
        onPress={row.onPress}
        unstable_keepPresented={row.keepsMenuPresented}
      >
        {row.label}
      </Stack.Toolbar.MenuAction>
    );
  return (
    <Stack.Toolbar.Menu
      key={`${row.label}-${index}`}
      icon={row.icon?.name}
      inline={row.inline}
      palette={row.layout === "palette"}
      title={row.label}
    >
      {row.items.map((child, position) => filterRow(child, position))}
    </Stack.Toolbar.Menu>
  );
}

function toolbarFilter(filter: HeaderFilter["filter"]) {
  const { accessibilityLabel, icon, label, menu, tintColor } = filterMenuBarItem(filter);
  return (
    <Stack.Toolbar.Menu
      key={label}
      accessibilityLabel={accessibilityLabel}
      icon={icon.name}
      tintColor={tintColor}
    >
      <Stack.Toolbar.Label>{label}</Stack.Toolbar.Label>
      {menu.items.map((child, position) => filterRow(child, position))}
    </Stack.Toolbar.Menu>
  );
}

// Called, never rendered: expo-router reads the type of each direct child of the toolbar.
function toolbarItem(action: ShownAction, index: number) {
  if (action === "gap") return <Stack.Toolbar.Spacer key={`gap-${index}`} width={space.sm} />;
  if ("control" in action)
    return (
      <Stack.Toolbar.View key={action.id} hidesSharedBackground>
        {action.control}
      </Stack.Toolbar.View>
    );
  if ("filter" in action) return toolbarFilter(action.filter);
  const variant = action.prominent ? "prominent" : undefined;
  if ("menu" in action)
    return (
      <Stack.Toolbar.Menu
        key={action.label}
        accessibilityLabel={action.label}
        disabled={action.disabled}
        icon={action.text ? undefined : action.icon}
        title={action.text ? action.label : undefined}
        variant={variant}
      >
        <Stack.Toolbar.Label>{action.text ?? action.label}</Stack.Toolbar.Label>
        {action.menu.map((item) => (
          <Stack.Toolbar.MenuAction key={item.id} icon={item.icon} onPress={item.onPress}>
            {item.title}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
    );
  return (
    <Stack.Toolbar.Button
      key={action.label}
      accessibilityLabel={action.label}
      disabled={action.disabled || action.busy}
      icon={action.icon}
      onPress={action.onPress}
      selected={action.selected}
      separateBackground={action.separate}
      tintColor={action.tint}
      variant={variant}
    >
      <Stack.Toolbar.Label>{action.label}</Stack.Toolbar.Label>
      {action.badge ? toolbarBadge(action.badge) : null}
    </Stack.Toolbar.Button>
  );
}

function toolbarBadge(badge: string | QueueBadge) {
  if (typeof badge === "string") return <Stack.Toolbar.Badge>{badge}</Stack.Toolbar.Badge>;
  return <Stack.Toolbar.Badge style={badge.style}>{badge.value}</Stack.Toolbar.Badge>;
}

function toolbarItems(actions: ShownAction[]) {
  return actions.map((action, index) => toolbarItem(action, index));
}

function DrawnMenu({ action }: { action: HeaderMenu }) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();
  return (
    <>
      <View ref={trigger} collapsable={false}>
        <GlassIconButton
          accessibilityLabel={action.label}
          accessibilityState={{ expanded: visible }}
          disabled={action.disabled}
          icon={action.icon}
          onPress={open}
          prominent={action.prominent}
        />
      </View>
      <MenuPopover
        anchor={anchor}
        items={action.menu.map(({ id, title, icon }) => ({ id, label: title, icon }))}
        onClose={close}
        onSelect={(id) => {
          close();
          action.menu.find((item) => item.id === id)?.onPress();
        }}
        visible={visible}
      />
    </>
  );
}

/** The same actions as circles, for a bar the app draws itself. */
export function DrawnHeaderActions({ actions }: { actions: HeaderAction[] }) {
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
      {shownActions(actions).map((action) => {
        if (action === "gap") return null;
        if ("control" in action) return <View key={action.id}>{action.control}</View>;
        if ("filter" in action)
          return <FilterMenu key={action.filter.accessibilityLabel} {...action.filter} />;
        if ("menu" in action) return <DrawnMenu key={action.label} action={action} />;
        return (
          <View key={action.label} ref={action.anchor} collapsable={false}>
            <GlassIconButton
              accessibilityLabel={action.label}
              accessibilityState={{ busy: action.busy, selected: action.selected }}
              disabled={action.disabled || action.busy}
              icon={action.icon}
              onPress={action.onPress}
              prominent={action.prominent}
              tintColor={action.tint}
            />
          </View>
        );
      })}
    </View>
  );
}

/**
 * The buttons of a native header, written once: toolbar items where the system draws Liquid Glass,
 * circles in the bar everywhere else. A side left out keeps what the navigator gives it.
 */
export function HeaderActions({ left, right }: { left?: HeaderAction[]; right?: HeaderAction[] }) {
  const navigation = useNavigation();
  const glass = isRealLiquidGlassAvailable();
  const leading = shownActions(left);
  const trailing = shownActions(right);
  useLayoutEffect(() => {
    if (glass) return;
    navigation.setOptions({
      ...(left && {
        headerLeft: leading.length
          ? () => (
              // Android sets the title flush against a custom left item.
              <View style={{ marginRight: process.env.EXPO_OS === "android" ? space.md : 0 }}>
                <DrawnHeaderActions actions={leading} />
              </View>
            )
          : undefined,
      }),
      ...(right && {
        headerRight: trailing.length ? () => <DrawnHeaderActions actions={trailing} /> : undefined,
      }),
    });
  });
  if (!glass) return null;
  return (
    <>
      {leading.length ? (
        <Stack.Toolbar placement="left">{toolbarItems(leading)}</Stack.Toolbar>
      ) : null}
      {trailing.length ? (
        <Stack.Toolbar placement="right">{toolbarItems(trailing)}</Stack.Toolbar>
      ) : null}
    </>
  );
}
