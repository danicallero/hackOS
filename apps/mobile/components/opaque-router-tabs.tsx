import { type MenuAction, MenuView } from "@expo/ui/community/menu";
import { NavigationBar } from "expo-navigation-bar";
import type { Href } from "expo-router";
import { usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { SFSymbol } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { GlassView } from "@/components/glass-view";
import {
  type RouterTabItem,
  type RouterTabRoute,
  RouterTabs,
  type RouterTabsSurfaceProps,
  type RouterTabsTheme,
  type SystemTabBarOverflow,
  useSystemTabBarGlassHeight,
} from "@/components/router-tabs";
import { SymbolView } from "@/components/symbol";
import { UserAvatar } from "@/components/user-avatar";
import { apiImageSource } from "@/lib/directory";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { mascotAvatar } from "@/lib/mascot-avatar";
import {
  operationsSectionFromPathname,
  resolveOperationsNavigationAction,
} from "@/lib/operations-navigation";
import {
  nativeMenuOrder,
  OVERFLOW_TAB_ICON,
  OVERFLOW_TAB_LABEL_KEY,
  OVERFLOW_TAB_ROUTE,
  type OverflowTabKey,
  overflowMenuPlacement,
} from "@/lib/overflow-tabs";
import { ROUTER_TAB_BAR_VERTICAL_WIDTH, useRouterTabBarInsets } from "@/lib/router-tabs-inset";
import { useTabPresentation } from "@/lib/tab-presentation";
import { emitTabReselect } from "@/lib/tab-reselect";
import { useTabShortcuts } from "@/lib/tab-shortcuts";
import type { TabKey } from "@/lib/tabs";
import { colors } from "@/theme/colors";
import { MIN_TARGET, radius, space, type } from "@/theme/tokens";

type TabLabelKey =
  | "tabAccount"
  | "tabActivities"
  | "helpDesk"
  | "tabDiary"
  | "tabQueue"
  | "tabQueueOperations"
  | "tabScan"
  | "tabSchedule";

interface TabDefinition {
  href: Href;
  icon: SFSymbol;
  labelKey: TabLabelKey;
  selectedIcon?: SFSymbol;
  triggerName: string;
}

/** H55 app adapter: capability-aware destinations for the reusable tab shell. */
export const TAB_DEFINITIONS: Record<TabKey, TabDefinition> = {
  schedule: {
    href: "/(tabs)/schedule",
    icon: "calendar",
    labelKey: "tabSchedule",
    triggerName: "schedule",
  },
  queue: {
    href: "/(tabs)/queue",
    icon: "hammer",
    labelKey: "tabQueue",
    selectedIcon: "hammer.fill",
    triggerName: "queue",
  },
  diary: {
    href: "/(tabs)/diary",
    icon: "person.2.crop.square.stack",
    labelKey: "tabDiary",
    selectedIcon: "person.2.crop.square.stack.fill",
    triggerName: "diary",
  },
  "help-desk": {
    href: "/(tabs)/help-desk",
    icon: "lifepreserver",
    labelKey: "helpDesk",
    selectedIcon: "lifepreserver.fill",
    triggerName: "help-desk",
  },
  operations: {
    href: "/(tabs)/operations",
    icon: "rectangle.3.group",
    labelKey: "tabQueueOperations",
    selectedIcon: "rectangle.3.group.fill",
    triggerName: "operations",
  },
  scan: {
    href: "/(tabs)/scan",
    icon: "wave.3.right",
    labelKey: "tabScan",
    triggerName: "scan",
  },
  activities: {
    href: "/(tabs)/activities",
    icon: "list.bullet.rectangle",
    labelKey: "tabActivities",
    selectedIcon: "list.bullet.rectangle.fill",
    triggerName: "activities",
  },
  account: {
    href: "/(tabs)/others/account",
    icon: "person.crop.circle",
    labelKey: "tabAccount",
    selectedIcon: "person.crop.circle.fill",
    triggerName: "others",
  },
};

/** The label of the tab that owns a `(tabs)` route segment, e.g. "diary". */
export function tabLabelKeyForSegment(segment: string | undefined): TabLabelKey | null {
  const definition = Object.values(TAB_DEFINITIONS).find((tab) => tab.triggerName === segment);
  return definition?.labelKey ?? null;
}

const REGISTERED_TAB_ROUTES: RouterTabRoute[] = [
  { href: "/(tabs)/schedule", name: "schedule" },
  { href: "/(tabs)/queue", name: "queue" },
  { href: "/(tabs)/diary", name: "diary" },
  { href: "/(tabs)/help-desk", name: "help-desk" },
  { href: "/(tabs)/operations", name: "operations" },
  { href: "/(tabs)/scan", name: "scan" },
  { href: "/(tabs)/activities", name: "activities" },
  { href: "/(tabs)/others/account", name: "others" },
];

function isSchedulePath(pathname: string): boolean {
  const path = pathname.replace(/\/\([^/]+\)/g, "");
  return path === "/schedule" || path.startsWith("/schedule/") || path.startsWith("/activities/");
}

/** Account owns its subpages but not the queue/diary/operations pseudo-tabs that share `/others`. */
function isAccountPath(pathname: string): boolean {
  return operationsSectionFromPathname(pathname) === "account";
}

export interface OpaqueRouterTabsProps {
  capabilities: string[];
  hasQueueItems: boolean;
  /** The signed-in person; their account photo replaces the Account symbol (#934). */
  account?: { userId?: number; name: string; image: string | null };
}

/** The system bar draws images, not views: the photo (session-authenticated) and its mascot. */
function accountPicture(account: NonNullable<OpaqueRouterTabsProps["account"]>) {
  const source = account.image ? apiImageSource(account.image) : null;
  const fallback = Image.resolveAssetSource(mascotAvatar(account.userId, account.name));
  return {
    fallbackUri: fallback?.uri ?? "",
    headers: source?.headers ?? {},
    uri: source?.uri ?? "",
  };
}

/** Matches the 22pt tab symbols; the ring adds a 1pt gap and a 2pt stroke. */
const TAB_AVATAR_SIZE = 22;
const TAB_AVATAR_FRAME = TAB_AVATAR_SIZE + 6;
const OVERFLOW_AVATAR_INSET = 14;

/** The account photo as a tab icon; the selected tab adds a ring in the tab tint. */
function AccountTabAvatar({
  userId,
  name,
  image,
  ringColor,
}: {
  userId?: number;
  name: string;
  image: string | null;
  ringColor: string | null;
}) {
  return (
    <View
      style={{
        alignItems: "center",
        borderColor: ringColor ?? "transparent",
        borderRadius: TAB_AVATAR_FRAME / 2,
        borderWidth: 2,
        height: TAB_AVATAR_FRAME,
        justifyContent: "center",
        width: TAB_AVATAR_FRAME,
      }}
    >
      <UserAvatar
        userId={userId}
        testID="account-tab-avatar"
        name={name}
        image={image}
        size={TAB_AVATAR_SIZE}
        persist
      />
    </View>
  );
}

/** The account photo inside the separated overflow circle, ringed in the tab tint. */
function OverflowAccountAvatar({
  userId,
  name,
  image,
  size,
  ringColor,
}: {
  userId?: number;
  name: string;
  image: string | null;
  size: number;
  ringColor: string;
}) {
  return (
    <View
      style={{
        alignItems: "center",
        borderColor: ringColor,
        borderRadius: size / 2,
        borderWidth: 2,
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      <UserAvatar
        userId={userId}
        testID="account-overflow-avatar"
        name={name}
        image={image}
        size={size - 6}
        persist
      />
    </View>
  );
}

/**
 * App-specific adapter for the reusable `RouterTabs` shell. The shell owns
 * the Liquid Glass/opaque geometry; this adapter owns hackOS capabilities,
 * copy, icons and the Others pseudo-tab menu.
 */
/**
 * H61-H67: pressing the selected Help desk tab pops its stack to the root in
 * one step, so repeated taps settle there instead of stepping between pages.
 */
export function reselectHelpDesk(
  router: { canDismiss: () => boolean; dismissAll: () => void },
  wasSelected: boolean,
): void {
  if (wasSelected && router.canDismiss()) router.dismissAll();
}

export function OpaqueRouterTabs({ capabilities, hasQueueItems, account }: OpaqueRouterTabsProps) {
  const { t } = useLocale();
  const systemColorScheme = useColorScheme();
  const fallbackColorScheme: "dark" | "light" = systemColorScheme === "dark" ? "dark" : "light";
  const tabIconColor = colors.label as string;
  const tabSelectedColor = colors.interactiveText as string;
  const presentation = useTabPresentation(capabilities, { hasQueueItems });
  const directTabLimit = presentation.directLimit;
  const maxTabsWithoutOverflow = presentation.withoutOverflow;
  const visibleTabKeys = presentation.visible;
  const overflowIds = presentation.overflow;
  const router = useRouter();
  const pathname = usePathname();
  // H55: Command+1...9 / Command+, on a hardware keyboard follow the visible order.
  useTabShortcuts([...visibleTabKeys, ...overflowIds], (id) => {
    const key = id as TabKey;
    if (visibleTabKeys.includes(key)) {
      router.navigate(TAB_DEFINITIONS[key].href);
      return;
    }
    const route = OVERFLOW_TAB_ROUTE[key as OverflowTabKey];
    if (resolveOperationsNavigationAction(pathname, route) !== "noop") router.replace(route);
  });
  const tabs: RouterTabItem[] = visibleTabKeys.map((key) => {
    const definition = TAB_DEFINITIONS[key];
    const { icon, selectedIcon } = definition;
    const accountImage = key === "account" ? account?.image : null;

    if (key === "account" && account) {
      return {
        href: definition.href,
        icon: (
          <AccountTabAvatar
            userId={account.userId}
            name={account.name}
            image={accountImage ?? null}
            ringColor={null}
          />
        ),
        isActive: isAccountPath,
        label: t(definition.labelKey),
        system: {
          picture: accountPicture(account),
          selectedSymbol: definition.selectedIcon ?? icon,
          symbol: icon,
        },
        name: definition.triggerName,
        selectedIcon: (
          <AccountTabAvatar
            userId={account.userId}
            name={account.name}
            image={accountImage ?? null}
            ringColor={tabSelectedColor}
          />
        ),
        testID: `opaque-tab-${key}`,
      };
    }

    return {
      href: definition.href,
      icon: (
        <SymbolView
          name={icon}
          size={22}
          tintColor={tabIconColor}
          weight="semibold"
          accessible={false}
        />
      ),
      isActive: key === "account" ? isAccountPath : key === "schedule" ? isSchedulePath : undefined,
      label: t(definition.labelKey),
      name: definition.triggerName,
      system: { selectedSymbol: selectedIcon ?? icon, symbol: icon },
      selectedIcon: (
        <SymbolView
          name={selectedIcon ?? icon}
          size={22}
          tintColor={tabSelectedColor}
          weight="semibold"
          accessible={false}
        />
      ),
      testID: `opaque-tab-${key}`,
    };
  });
  const overflow = useOverflowDestinations(overflowIds);
  const systemOverflow: SystemTabBarOverflow | undefined =
    overflowIds.length > 0
      ? {
          items: overflow.items.map(({ id, title }) => ({
            id,
            selected: id === overflow.activeOverflowId,
            symbol: OVERFLOW_TAB_ICON[id as OverflowTabKey],
            title,
          })),
          onSelect: (id) => {
            void haptic("selection");
            overflow.select(id);
          },
          selected: overflow.activeOverflowId !== null,
          symbol: overflow.activeOverflowId
            ? OVERFLOW_TAB_ICON[overflow.activeOverflowId]
            : "ellipsis",
          testID: "opaque-others-menu",
          title: overflow.activeOverflowId
            ? t(OVERFLOW_TAB_LABEL_KEY[overflow.activeOverflowId])
            : t("tabOthers"),
        }
      : undefined;
  const fallbackTheme: Partial<RouterTabsTheme> = {
    label: colors.label,
    selectedLabel: colors.interactiveText,
    selectedSurface: colors.accentSurface,
    surface: colors.surface,
  };

  return (
    <>
      <StatusBar style="auto" />
      {Platform.OS === "android" ? <NavigationBar style="auto" /> : null}
      <RouterTabs
        colorScheme={fallbackColorScheme}
        onTabPress={(tab, wasSelected) => {
          void haptic("selection");
          // H55: Account owns pushed settings; pressing its tab returns to the profile.
          if (tab.name === TAB_DEFINITIONS.account.triggerName) {
            router.navigate(OVERFLOW_TAB_ROUTE.account);
          } else if (tab.name === TAB_DEFINITIONS["help-desk"].triggerName) {
            // H61-H67: both entering and reselecting open the root; do not
            // resume the last coverage/profile page from another tab.
            if (wasSelected) reselectHelpDesk(router, true);
            else router.replace(TAB_DEFINITIONS["help-desk"].href);
          } else if (
            tab.name === "schedule" &&
            pathname.replace(/\/\([^/]+\)/g, "").startsWith("/activities/")
          ) {
            router.navigate(TAB_DEFINITIONS.schedule.href);
          } else if (wasSelected) {
            emitTabReselect(tab.name);
          }
        }}
        onTabSelect={(index) => {
          void haptic("selection");
          if (visibleTabKeys[index] === "account") router.navigate(OVERFLOW_TAB_ROUTE.account);
          if (visibleTabKeys[index] === "help-desk")
            router.replace(TAB_DEFINITIONS["help-desk"].href);
        }}
        overflow={
          overflowIds.length > 0 ? (
            <OpaqueOverflowMenu
              activeIconColor={tabSelectedColor}
              colorScheme={fallbackColorScheme}
              iconColor={tabIconColor}
              overflowIds={overflowIds}
              account={account}
            />
          ) : null
        }
        systemOverflow={systemOverflow}
        hidden={pathname.replace(/\/\([^/]+\)/g, "") === "/others/people"}
        maxDirectTabs={directTabLimit}
        maxTabsWithoutOverflow={maxTabsWithoutOverflow}
        fallbackTheme={fallbackTheme}
        routes={REGISTERED_TAB_ROUTES}
        surfaceComponent={OpaqueRouterTabsSurface}
        tabs={tabs}
        testID="opaque-router-tabs"
        theme={{
          label: colors.label,
          selectedLabel: colors.interactiveText,
          selectedSurface: colors.accentSurface,
          shadow: colors.controlShadow,
          surface: colors.surface,
          transparent: colors.transparent,
        }}
      />
    </>
  );
}

/**
 * The clear Liquid Glass material loses its perimeter against a light canvas,
 * making the tab bar read as an opaque white strip. Use the same regular,
 * interactive material as the app's other floating controls in light mode;
 * its native rim and refraction retain the liquid-glass affordance. Dark
 * surfaces keep the clearer treatment, where the surrounding contrast already
 * defines the bar cleanly.
 */
function OpaqueRouterTabsSurface({
  children,
  colorScheme,
  isInteractive,
  mode,
  style,
  testID,
}: RouterTabsSurfaceProps) {
  return (
    <GlassView
      colorScheme={colorScheme}
      glassEffectStyle={mode === "liquid-glass" && colorScheme === "light" ? "regular" : "clear"}
      isInteractive={isInteractive}
      style={style}
      testID={testID}
    >
      {children}
    </GlassView>
  );
}

interface OpaqueOverflowMenuProps {
  activeIconColor: string;
  /** Matches the surrounding tab bar's own light/dark resolution (system
   *  scheme everywhere, forced dark over the scanner's camera view) — only
   *  consumed by the Android card menu; iOS's native `MenuView` already
   *  adapts to the system appearance on its own. */
  colorScheme: "dark" | "light";
  iconColor: string;
  overflowIds: OverflowTabKey[];
  account?: OpaqueRouterTabsProps["account"];
}

/**
 * The Others circle shows the active overflow destination. On a compact
 * phone a participant's Account lives here, so its account photo replaces
 * the person symbol just as it does on a direct Account tab (#934).
 */
function OverflowTriggerIcon({
  account,
  activeIconColor,
  activeOverflowId,
  circleSize,
  iconColor,
}: {
  account: OpaqueOverflowMenuProps["account"];
  activeIconColor: string;
  activeOverflowId: OverflowTabKey | null;
  circleSize: number;
  iconColor: string;
}) {
  if (activeOverflowId === "account" && account) {
    // The circle is large, so the ringed photo sits inset in it rather than
    // shrinking to a tab-icon size.
    return (
      <OverflowAccountAvatar
        userId={account.userId}
        name={account.name}
        image={account.image}
        size={Math.round(circleSize - OVERFLOW_AVATAR_INSET * 2)}
        ringColor={activeIconColor}
      />
    );
  }
  return (
    <SymbolView
      name={activeOverflowId ? OVERFLOW_TAB_ICON[activeOverflowId] : "ellipsis"}
      size={22}
      tintColor={activeOverflowId ? activeIconColor : iconColor}
      weight="semibold"
      accessible={false}
    />
  );
}

interface OpaqueOperationsMenuItem extends MenuAction {
  id: OverflowTabKey;
  label: string;
  route: (typeof OVERFLOW_TAB_ROUTE)[OverflowTabKey];
}

/** The overflow destinations in menu order, the open one, and the navigation to one. */
function useOverflowDestinations(overflowIds: OverflowTabKey[]) {
  const { t } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const focusedSection = operationsSectionFromPathname(pathname);
  const activeOverflowId =
    focusedSection !== "external" && overflowIds.includes(focusedSection) ? focusedSection : null;
  const items: OpaqueOperationsMenuItem[] = nativeMenuOrder(overflowIds).map((id) => ({
    id,
    image: OVERFLOW_TAB_ICON[id],
    label: t(OVERFLOW_TAB_LABEL_KEY[id]),
    route: OVERFLOW_TAB_ROUTE[id],
    state: focusedSection === id ? "on" : "off",
    title: t(OVERFLOW_TAB_LABEL_KEY[id]),
  }));

  const select = (selectedId: string) => {
    const item = items.find(({ id }) => id === selectedId);
    if (!item) return;
    const action = resolveOperationsNavigationAction(pathname, item.route);
    if (action === "noop") return;
    router.replace(item.route);
  };

  return { activeOverflowId, items, select };
}

/**
 * Android's `MenuView` falls back to a Material `DropdownMenu` (see
 * `@expo/ui`'s Jetpack Compose implementation) — a small system-styled list
 * anchored flush to the trigger, visually inconsistent with every other
 * rounded/grouped surface this app uses and nothing like the card-style
 * context menu iOS renders natively for the same `MenuView`. Android gets a
 * hand-rolled menu that reproduces that iOS card look instead (same anchored
 * `Modal` + `GlassView` recipe as `ScheduleFilterPanel`), so the Others
 * control reads the same on both platforms.
 */
function OpaqueOverflowMenu(props: OpaqueOverflowMenuProps) {
  return Platform.OS === "android" ? (
    <AndroidOverflowMenu {...props} />
  ) : (
    <NativeOverflowMenu {...props} />
  );
}

function NativeOverflowMenu({
  account,
  activeIconColor,
  iconColor,
  overflowIds,
}: OpaqueOverflowMenuProps) {
  const { t } = useLocale();
  const { tabBarHeight: horizontalBarHeight, vertical } = useRouterTabBarInsets();
  // In the vertical bar the overflow circle is as wide as the bar cells.
  // H55 (#1360): beside the system bar the circle takes its glass height.
  const glassHeight = useSystemTabBarGlassHeight();
  const systemHeight = vertical ? null : glassHeight;
  const tabBarHeight = vertical
    ? ROUTER_TAB_BAR_VERTICAL_WIDTH
    : (systemHeight ?? horizontalBarHeight);
  const { activeOverflowId, items, select } = useOverflowDestinations(overflowIds);
  const onAction = ({ nativeEvent }: { nativeEvent: { event: string } }) =>
    select(nativeEvent.event);

  return (
    <MenuView
      actions={items}
      onOpenMenu={() => void haptic("selection")}
      onPressAction={onAction}
      shouldOpenOnLongPress={false}
      style={{ height: tabBarHeight, width: tabBarHeight }}
      testID="opaque-others-menu"
    >
      <View
        accessible
        accessibilityLabel={
          activeOverflowId ? t(OVERFLOW_TAB_LABEL_KEY[activeOverflowId]) : t("tabOthers")
        }
        accessibilityRole="button"
        accessibilityState={{ selected: activeOverflowId !== null }}
        style={{
          alignItems: "center",
          borderRadius: tabBarHeight / 2,
          height: tabBarHeight,
          justifyContent: "center",
          width: tabBarHeight,
        }}
      >
        <OverflowTriggerIcon
          account={account}
          activeIconColor={activeIconColor}
          activeOverflowId={activeOverflowId}
          circleSize={tabBarHeight}
          iconColor={iconColor}
        />
      </View>
    </MenuView>
  );
}

const ANDROID_OVERFLOW_MENU_WIDTH = 230;
const ANDROID_OVERFLOW_MENU_Z_INDEX = 1000;
// Clearance between the trigger circle and the card, matching the gap
// `ScheduleFilterPanel` leaves under its own anchor.
const ANDROID_OVERFLOW_MENU_GAP = 8;

function AndroidOverflowMenu({
  account,
  activeIconColor,
  colorScheme,
  iconColor,
  overflowIds,
}: OpaqueOverflowMenuProps) {
  const { t } = useLocale();
  const { tabBarHeight: horizontalBarHeight, vertical } = useRouterTabBarInsets();
  const tabBarHeight = vertical ? ROUTER_TAB_BAR_VERTICAL_WIDTH : horizontalBarHeight;
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const pathname = usePathname();
  const router = useRouter();
  const triggerRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ bottom: number; left: number } | null>(null);
  const focusedSection = operationsSectionFromPathname(pathname);
  const activeOverflowId =
    focusedSection !== "external" && overflowIds.includes(focusedSection) ? focusedSection : null;
  const items = overflowIds.map((id) => ({
    icon: OVERFLOW_TAB_ICON[id],
    id,
    label: t(OVERFLOW_TAB_LABEL_KEY[id]),
    route: OVERFLOW_TAB_ROUTE[id],
  }));

  // A resize, rotation or fold moves the trigger: the open card's anchor would be stale.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the window size is the trigger
  useEffect(() => {
    setAnchor(null);
  }, [windowHeight, windowWidth]);

  function openMenu() {
    void haptic("selection");
    triggerRef.current?.measureInWindow((x, y, width) => {
      setAnchor(
        overflowMenuPlacement(
          { x, y, width },
          { height: windowHeight, width: windowWidth },
          ANDROID_OVERFLOW_MENU_WIDTH,
          ANDROID_OVERFLOW_MENU_GAP,
        ),
      );
    });
  }

  function selectItem(item: (typeof items)[number]) {
    setAnchor(null);
    const action = resolveOperationsNavigationAction(pathname, item.route);
    if (action === "noop") return;
    router.replace(item.route);
  }

  return (
    <>
      <Pressable
        ref={triggerRef}
        accessibilityLabel={
          activeOverflowId ? t(OVERFLOW_TAB_LABEL_KEY[activeOverflowId]) : t("tabOthers")
        }
        accessibilityRole="button"
        accessibilityState={{ expanded: anchor !== null, selected: activeOverflowId !== null }}
        onPress={openMenu}
        style={{
          alignItems: "center",
          borderRadius: tabBarHeight / 2,
          height: tabBarHeight,
          justifyContent: "center",
          width: tabBarHeight,
        }}
        testID="opaque-others-menu"
      >
        <OverflowTriggerIcon
          account={account}
          activeIconColor={activeIconColor}
          activeOverflowId={activeOverflowId}
          circleSize={tabBarHeight}
          iconColor={iconColor}
        />
      </Pressable>
      {anchor ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setAnchor(null)}>
          <Pressable
            accessibilityLabel={t("close")}
            accessibilityRole="button"
            onPress={() => setAnchor(null)}
            style={{ flex: 1 }}
          >
            <View
              style={{
                bottom: anchor.bottom,
                left: anchor.left,
                position: "absolute",
                width: ANDROID_OVERFLOW_MENU_WIDTH,
                zIndex: ANDROID_OVERFLOW_MENU_Z_INDEX + 1,
              }}
            >
              <GlassView
                colorScheme={colorScheme}
                glassEffectStyle="regular"
                style={{
                  borderColor:
                    colorScheme === "dark" ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)",
                  borderCurve: "continuous",
                  borderRadius: radius.control + space.hair,
                  borderWidth: 0.5,
                  elevation: 12,
                  overflow: "hidden",
                  // Native drop shadows stay black in both appearances.
                  shadowColor: colors.shadow,
                  shadowOffset: { height: 6, width: 0 },
                  shadowOpacity: colorScheme === "dark" ? 0.4 : 0.15,
                  shadowRadius: 16,
                }}
              >
                {items.map((item, index) => (
                  <AndroidOverflowMenuRow
                    key={item.id}
                    colorScheme={colorScheme}
                    icon={item.icon}
                    label={item.label}
                    last={index === items.length - 1}
                    selected={item.id === activeOverflowId}
                    onPress={() => selectItem(item)}
                  />
                ))}
              </GlassView>
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

function AndroidOverflowMenuRow({
  colorScheme,
  icon,
  label,
  last,
  selected,
  onPress,
}: {
  colorScheme: "dark" | "light";
  icon: SFSymbol;
  label: string;
  last: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const dark = colorScheme === "dark";
  const labelColor = dark ? "white" : "black";
  const mutedIconColor = dark ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.45)";

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={() => {
          void haptic("selection");
          onPress();
        }}
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: 10,
          minHeight: MIN_TARGET,
          paddingHorizontal: 14,
          paddingVertical: 12,
        }}
      >
        <Text
          selectable={false}
          style={{
            color: selected ? colors.accent : labelColor,
            flex: 1,
            fontSize: type.subhead.fontSize,
            fontWeight: selected ? "600" : "400",
          }}
        >
          {label}
        </Text>
        <SymbolView
          accessible={false}
          name={icon}
          tintColor={selected ? colors.accent : mutedIconColor}
          size={17}
        />
      </Pressable>
      {last ? null : (
        <View
          style={{
            backgroundColor: dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
            height: 0.5,
            marginLeft: 14,
          }}
        />
      )}
    </>
  );
}
