import {
  type MenuAction,
  type MenuComponentProps,
  type MenuComponentRef,
  MenuView as NativeMenuView,
} from "@expo/ui/community/menu";
import {
  RNHostView,
  Button as SwiftButton,
  Host as SwiftHost,
  Image as SwiftImage,
  Label as SwiftLabel,
  Menu as SwiftMenu,
  Section as SwiftSection,
  Toggle as SwiftToggle,
} from "@expo/ui/swift-ui";
import { disabled as disabledModifier } from "@expo/ui/swift-ui/modifiers";
import {
  Fragment,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { colors, motion, radius, space, type } from "@/theme";

export type { MenuAction, MenuComponentRef };

/**
 * A menu action that may carry an app image where SF Symbols has none (brand
 * marks, #934, #935): an asset-catalog template image in the iOS system menu
 * and the matching glyph in the Android popover.
 */
export type AppMenuAction = Omit<MenuAction, "subactions"> & {
  subactions?: AppMenuAction[];
  /** iOS asset-catalog image (a vector template), in place of an SF Symbol. */
  assetImage?: string;
  /** The same mark for the Android popover. */
  glyph?: ReactNode;
};

type AppMenuProps = Omit<MenuComponentProps, "actions"> & {
  actions: AppMenuAction[];
  ref?: Ref<MenuComponentRef>;
};

export interface MenuPopoverItem {
  id: string;
  label: string;
  icon?: string;
  /** A custom trailing image (e.g. a network glyph); the checkmark then leads, as in UIKit. */
  glyph?: ReactNode;
  selected?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  /** Heading shown above the first item of each run sharing the same value. */
  section?: string;
  /** Starts a new group, separated by a thicker gap like UIKit's inline menus. */
  groupStart?: boolean;
  /** Rows sharing a name collapse into one drill-in row of their section. */
  submenu?: string;
  /** Symbol of the drill-in row; a checkmark while a `marksSelection` row of it is selected. */
  submenuIcon?: string;
  marksSelection?: boolean;
  /** Trailing hint of a drill-in row. */
  value?: string;
  /** Consecutive choice rows of a section are drawn as side-by-side buttons. */
  choice?: boolean;
  /** Picking this row dismisses the menu; by default it stays open for further toggles. */
  closes?: boolean;
}

type PopoverRow = MenuPopoverItem & { back?: boolean; opens?: string };
type PopoverBlock = { rows: PopoverRow[]; choice: boolean };

/** The choice a drill-in row hides: the one picked label, or how many of a multi-select are on. */
function submenuValue(own: MenuPopoverItem[]): string | undefined {
  const picked = own.filter((other) => other.selected);
  if (picked.length === 0) return undefined;
  return picked.length === 1 ? picked[0]?.label : String(picked.length);
}

/** Collapses submenu rows into one drill-in row each, or lists the open submenu behind a back row. */
function popoverRows(items: MenuPopoverItem[], open: string | null): PopoverRow[] {
  if (open !== null) {
    return [
      { id: "__back", label: open, icon: "chevron.left", back: true },
      ...items.filter((item) => item.submenu === open),
    ];
  }
  const rows: PopoverRow[] = [];
  for (const item of items) {
    if (!item.submenu) {
      rows.push(item);
      continue;
    }
    if (rows.some((row) => row.opens === item.submenu && row.section === item.section)) continue;
    const own = items.filter((other) => other.submenu === item.submenu);
    rows.push({
      id: `__submenu:${item.submenu}`,
      label: item.submenu,
      section: item.section,
      groupStart: item.groupStart,
      value: submenuValue(own),
      opens: item.submenu,
      icon: own.some((other) => other.marksSelection && other.selected)
        ? "checkmark"
        : (own.find((other) => other.submenuIcon)?.submenuIcon ?? undefined),
    });
  }
  return rows;
}

function popoverBlocks(rows: PopoverRow[]): PopoverBlock[] {
  const blocks: PopoverBlock[] = [];
  for (const row of rows) {
    const last = blocks[blocks.length - 1];
    if (row.choice && last?.choice && last.rows[0]?.section === row.section) last.rows.push(row);
    else blocks.push({ rows: [row], choice: !!row.choice });
  }
  return blocks;
}

interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MENU_WIDTH = 250;
const CHECK_COLUMN = 16;
const SYMBOL_COLUMN = 22;
const EDGE = space.lg;

/** Measure a trigger and hold the open state of the popover that hangs off it. */
export function useMenuPopover() {
  const trigger = useRef<View>(null);
  const [visible, setVisible] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const open = useCallback(() => {
    setVisible(true);
    trigger.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
  }, []);
  const close = useCallback(() => {
    setVisible(false);
    setAnchor(null);
  }, []);
  return { trigger, visible, anchor, open, close };
}

/**
 * The iOS context menu drawn for Android (H55, H59): a rounded `elevatedSurface`
 * card anchored under its trigger, hairline-separated rows, trailing checkmark,
 * red destructive rows, dimmed-nothing scrim like UIKit. Replaces Material's
 * DropdownMenu and the old AndroidFilterMenu card. Used by `MenuView` below and
 * by `AndroidFilterMenu`.
 */
export function MenuPopover({
  visible,
  anchor,
  items,
  onSelect,
  onClose,
  align = "right",
}: {
  visible: boolean;
  /** Null until the trigger is measured: the menu hangs from the top-right corner. */
  anchor: Anchor | null;
  items: MenuPopoverItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
  align?: "left" | "right";
}) {
  const { t } = useLocale();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const topInset = useAndroidTopInset();
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) setOpenSubmenu(null);
  }, [visible]);
  if (!visible) return null;
  const blocks = popoverBlocks(popoverRows(items, openSubmenu));
  const pick = (row: PopoverRow) => {
    if (row.back) setOpenSubmenu(null);
    else if (row.opens) setOpenSubmenu(row.opens);
    else onSelect(row.id);
  };
  const at = anchor ?? { x: windowWidth, y: topInset, width: 0, height: 44 };
  const leadingCheck = items.some((item) => item.glyph);
  // Filter-style menus read as columns: check, symbol, label, then a chevron for a submenu.
  // A selectable list with symbols keeps the check in its own column so it never replaces one.
  const structured =
    items.some((item) => item.section || item.submenu || item.choice) ||
    (items.some((item) => item.icon) && items.some((item) => item.selected));
  const hasSymbols = items.some((item) => item.icon && !item.choice);
  const labelInset =
    space.lg + CHECK_COLUMN + space.md + (hasSymbols ? SYMBOL_COLUMN + space.md : 0);

  const left = Math.max(
    EDGE,
    Math.min(
      windowWidth - MENU_WIDTH - EDGE,
      align === "left" ? at.x : at.x + at.width - MENU_WIDTH,
    ),
  );
  const below = at.y + at.height + space.sm;
  const room = windowHeight - below - EDGE;
  // Flip above the trigger when the lower half cannot hold a useful menu.
  const above = room < 200 && at.y > room;
  const maxHeight = above ? at.y - space.sm - EDGE : room;

  return (
    <Modal transparent statusBarTranslucent visible animationType="none" onRequestClose={onClose}>
      <Pressable
        accessibilityLabel={t("close")}
        accessibilityRole="button"
        onPress={onClose}
        style={{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }}
      />
      <Animated.View
        entering={FadeIn.duration(motion.duration.fast)}
        exiting={FadeOut.duration(motion.duration.fast)}
        style={{
          backgroundColor: colors.elevatedSurface,
          borderCurve: "continuous",
          borderRadius: radius.container,
          boxShadow: "0 8px 30px rgba(0, 0, 0, 0.22)",
          left,
          maxHeight,
          overflow: "hidden",
          position: "absolute",
          width: MENU_WIDTH,
          ...(above ? { bottom: windowHeight - at.y + space.sm } : { top: below }),
        }}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={{ paddingVertical: space.xs }}
          overScrollMode="never"
        >
          {blocks.map((block, index) => {
            const first = block.rows[0];
            if (!first) return null;
            const previous = blocks[index - 1]?.rows[0];
            const heading =
              first.section && first.section !== previous?.section ? (
                <Text
                  accessibilityRole="header"
                  style={{
                    ...type.footnote,
                    color: colors.secondaryLabel,
                    fontWeight: "600",
                    paddingLeft: space.lg,
                    paddingRight: space.lg,
                    paddingBottom: space.xs,
                    paddingTop: space.md,
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  {first.section}
                </Text>
              ) : index > 0 && !blocks[index - 1]?.choice ? (
                <View
                  style={{
                    backgroundColor: first.groupStart ? colors.hover : colors.separator,
                    height: first.groupStart ? space.sm : 0.5,
                    marginLeft: first.groupStart ? 0 : structured ? labelInset : space.lg,
                  }}
                />
              ) : null;
            if (block.choice) {
              return (
                <Fragment key={first.id}>
                  {heading}
                  <View style={{ flexDirection: "row", gap: space.sm, padding: space.sm }}>
                    {block.rows.map((row) => (
                      <PressableFeedback
                        accessibilityRole="button"
                        accessibilityState={{ selected: !!row.selected }}
                        key={row.id}
                        onPress={() => pick(row)}
                        style={{
                          alignItems: "center",
                          backgroundColor: row.selected ? colors.hover : "transparent",
                          borderRadius: radius.control,
                          flex: 1,
                          gap: space.xxs,
                          justifyContent: "center",
                          minHeight: 64,
                          padding: space.sm,
                        }}
                      >
                        {row.icon ? (
                          <SymbolView
                            accessible={false}
                            name={row.icon as never}
                            size={20}
                            tintColor={colors.label}
                          />
                        ) : null}
                        <Text numberOfLines={1} style={{ ...type.footnote, color: colors.label }}>
                          {row.label}
                        </Text>
                      </PressableFeedback>
                    ))}
                  </View>
                </Fragment>
              );
            }
            const item = first;
            return (
              <Fragment key={item.id}>
                {heading}
                <PressableFeedback
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: !!item.selected, disabled: !!item.disabled }}
                  disabled={item.disabled}
                  feedback="row"
                  onPress={() => pick(item)}
                  style={{
                    alignItems: "center",
                    flexDirection: "row",
                    gap: space.md,
                    minHeight: 44,
                    paddingHorizontal: space.lg,
                  }}
                >
                  {structured ? (
                    <>
                      <View style={{ alignItems: "center", width: CHECK_COLUMN }}>
                        {item.back ? (
                          <SymbolView
                            accessible={false}
                            name="chevron.left"
                            size={15}
                            tintColor={colors.label}
                            weight="semibold"
                          />
                        ) : item.selected || item.icon === "checkmark" ? (
                          <SymbolView
                            accessible={false}
                            name="checkmark"
                            size={15}
                            tintColor={colors.label}
                            weight="semibold"
                          />
                        ) : null}
                      </View>
                      {hasSymbols ? (
                        <View style={{ alignItems: "center", width: SYMBOL_COLUMN }}>
                          {item.icon && item.icon !== "checkmark" && !item.back ? (
                            <SymbolView
                              accessible={false}
                              name={item.icon as never}
                              size={18}
                              tintColor={colors.label}
                            />
                          ) : null}
                        </View>
                      ) : null}
                    </>
                  ) : null}
                  {!structured && leadingCheck ? (
                    <View style={{ alignItems: "center", width: 15 }}>
                      {item.selected ? (
                        <SymbolView
                          accessible={false}
                          name="checkmark"
                          size={15}
                          tintColor={colors.label}
                          weight="semibold"
                        />
                      ) : null}
                    </View>
                  ) : null}
                  {!structured && item.back ? (
                    <SymbolView
                      accessible={false}
                      name="chevron.left"
                      size={15}
                      tintColor={colors.label}
                      weight="semibold"
                    />
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={2}
                      style={{
                        ...type.body,
                        color: item.destructive ? colors.destructive : colors.label,
                        fontWeight: item.back ? "600" : undefined,
                      }}
                    >
                      {item.label}
                    </Text>
                    {item.opens && item.value ? (
                      <Text
                        numberOfLines={1}
                        style={{ ...type.footnote, color: colors.secondaryLabel }}
                      >
                        {item.value}
                      </Text>
                    ) : null}
                  </View>
                  {structured ? null : item.glyph ? (
                    item.glyph
                  ) : item.back ? null : item.selected && !leadingCheck ? (
                    <SymbolView
                      accessible={false}
                      name="checkmark"
                      size={15}
                      tintColor={colors.label}
                      weight="semibold"
                    />
                  ) : item.icon ? (
                    <SymbolView
                      accessible={false}
                      name={item.icon as never}
                      size={17}
                      tintColor={item.destructive ? colors.destructive : colors.label}
                    />
                  ) : null}
                  {item.opens ? (
                    <SymbolView
                      accessible={false}
                      name="chevron.right"
                      size={13}
                      tintColor={colors.secondaryLabel}
                      weight="semibold"
                    />
                  ) : null}
                </PressableFeedback>
              </Fragment>
            );
          })}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/** Flattens `subactions` into one list; inline submenus become separated groups. */
function toItems(actions: AppMenuAction[]): MenuPopoverItem[] {
  const out: MenuPopoverItem[] = [];
  for (const action of actions) {
    if (action.attributes?.hidden) continue;
    if (action.subactions?.length) {
      const children = toItems(action.subactions);
      if (children[0]) children[0].groupStart = out.length > 0;
      out.push(...children);
      continue;
    }
    out.push({
      id: action.id ?? action.title,
      label: action.title,
      icon: typeof action.image === "string" ? action.image : undefined,
      glyph: action.glyph,
      selected: action.state === "on",
      destructive: action.attributes?.destructive,
      disabled: action.attributes?.disabled,
    });
  }
  return out;
}

function AndroidMenu({
  actions,
  onPressAction,
  onOpenMenu,
  onCloseMenu,
  shouldOpenOnLongPress = false,
  style,
  testID,
  children,
  ref,
}: AppMenuProps) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();
  const show = useCallback(() => {
    void haptic("selection");
    onOpenMenu?.();
    open();
  }, [onOpenMenu, open]);
  const hide = useCallback(() => {
    close();
    onCloseMenu?.();
  }, [close, onCloseMenu]);
  useImperativeHandle(ref, () => ({ show }), [show]);

  return (
    <>
      <Pressable
        ref={trigger}
        onLongPress={shouldOpenOnLongPress ? show : undefined}
        onPress={shouldOpenOnLongPress ? undefined : show}
        style={style}
        testID={testID}
      >
        {children as ReactNode}
      </Pressable>
      <MenuPopover
        anchor={anchor}
        visible={visible}
        items={toItems(actions)}
        onClose={hide}
        onSelect={(id) => {
          hide();
          onPressAction?.({ nativeEvent: { event: id } });
        }}
      />
    </>
  );
}

/**
 * The app's one context menu (H55, H59): UIKit's native menu through
 * `@expo/ui` on iOS, the matching popover (`MenuPopover`) on Android. Same
 * props as `@expo/ui/community/menu`, so call sites only change the import.
 */
export function MenuView(props: AppMenuProps) {
  if (Platform.OS === "android") return <AndroidMenu {...props} />;
  if (hasAssetImage(props.actions)) return <AssetImageMenu {...props} />;
  return <NativeMenuView {...props} actions={props.actions as MenuAction[]} />;
}

function hasAssetImage(actions: AppMenuAction[]): boolean {
  return actions.some(
    (action) => action.assetImage !== undefined || hasAssetImage(action.subactions ?? []),
  );
}

/**
 * The iOS system menu built from `@expo/ui`'s SwiftUI views, like its
 * community `MenuView`, but with app images: that wrapper passes only SF
 * Symbol names, while SwiftUI menu items take any `Label` icon.
 */
function AssetImageMenu({ actions, onPressAction, style, testID, children }: AppMenuProps) {
  const render = (action: AppMenuAction): ReactNode => {
    if (action.attributes?.hidden) return null;
    const key = action.id ?? action.title;
    if (action.subactions?.length) {
      const items = action.subactions.map(render);
      return action.displayInline ? (
        <SwiftSection key={key} title={action.title || undefined}>
          {items}
        </SwiftSection>
      ) : (
        <SwiftMenu key={key} label={action.title}>
          {items}
        </SwiftMenu>
      );
    }
    const fire = () => onPressAction?.({ nativeEvent: { event: key } });
    const modifiers = action.attributes?.disabled ? [disabledModifier(true)] : undefined;
    const systemImage = typeof action.image === "string" ? action.image : undefined;
    const label = action.assetImage ? (
      <SwiftLabel title={action.title} icon={<SwiftImage assetName={action.assetImage} />} />
    ) : undefined;
    if (action.state === "on" || action.state === "off") {
      return (
        <SwiftToggle
          key={key}
          label={label ? undefined : action.title}
          systemImage={label ? undefined : systemImage}
          isOn={action.state === "on"}
          onIsOnChange={fire}
          modifiers={modifiers}
        >
          {label}
        </SwiftToggle>
      );
    }
    return (
      <SwiftButton
        key={key}
        label={label ? undefined : action.title}
        systemImage={label ? undefined : systemImage}
        role={action.attributes?.destructive ? "destructive" : undefined}
        modifiers={modifiers}
        onPress={fire}
      >
        {label}
      </SwiftButton>
    );
  };
  return (
    <SwiftHost matchContents style={style} testID={testID} ignoreSafeArea="all">
      <SwiftMenu
        label={
          <RNHostView matchContents>
            {/* biome-ignore lint/complexity/noUselessFragments: SwiftMenu's label prop needs a ReactElement, children is a ReactNode */}
            <>{children}</>
          </RNHostView>
        }
      >
        {actions.map(render)}
      </SwiftMenu>
    </SwiftHost>
  );
}
