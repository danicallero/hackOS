import { useNavigation, useRouter } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import Stack from "expo-router/stack";
import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform, ScrollView, Text, TextInput, View } from "react-native";
import { MenuPopover, useMenuPopover } from "@/components/app-menu";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { FilterMenu } from "@/components/filter-menu";
import { ScrollBarTitle, useBarCentreY, useNameReveal } from "@/components/floating-title";
import { useInk } from "@/components/form-ink";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EntryBackToolbar } from "@/components/header-back-button";
import { CircleButton, NavRow } from "@/components/project-ui";
import { ScrollEdge } from "@/components/scroll-edge";
import { SearchField } from "@/components/searchable-picker";
import type { SymbolView, SymbolViewProps } from "@/components/symbol";
import { useBarTitleOptions } from "@/lib/bar-title";
import { seedChallengeSelection, useChallengeSelection } from "@/lib/help-challenge-selection";
import type { HelpChallenge, HelpTopic } from "@/lib/help-desk";
import { seedTopicSelection, useTopicSelection } from "@/lib/help-topic-selection";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { fixedScrollHeaderOptions, screenTitleElement } from "@/lib/screen-header-options";
import { searchBarTextHandlers } from "@/lib/use-header-search";
import { useEndReached } from "@/lib/use-infinite-list";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { HelpBackdrop, HelpHero, HelpInk, HelpScrollContext, type HelpTone } from "./surface";

type MenuIcon = ComponentProps<typeof Stack.Toolbar.MenuAction>["icon"] & string;

/** The bar's destinations. A single one is drawn as its own button instead of a menu. */
export interface HelpPageMenu {
  label: string;
  items: { id: string; title: string; icon: MenuIcon; selected?: boolean; onPress: () => void }[];
}

/** The persistent filter menu: toggles under optional section headings. */
export interface HelpFilterMenu {
  label: string;
  /** A filter or a non-default order is applied. */
  active: boolean;
  items: {
    id: string;
    title: string;
    icon?: ComponentProps<typeof SymbolView>["name"];
    selected?: boolean;
    section?: string;
    choice?: boolean;
    submenu?: string;
    submenuIcon?: ComponentProps<typeof SymbolView>["name"];
    marksSelection?: boolean;
    groupStart?: boolean;
    onPress: () => void;
  }[];
}

export interface HelpPageAction {
  icon: "plus" | "hand.raised";
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

/**
 * Where a help desk list gets its search: iOS uses the native header search
 * (as Schedule, R025); Android has no integrated-button search, so a single
 * inset field leads the list there. Never both.
 */
export function helpSearchSurface(os: string = Platform.OS): "native" | "inline" {
  return os === "ios" ? "native" : "inline";
}

/**
 * The scrolling page every help desk screen shares: the help desk's wash behind a native
 * large title (or fixed title), back item (hidden on a tab root), pull to refresh, an optional
 * trailing toolbar action (a glass circle on iOS 26) and an optional native search bar.
 */
export function HelpPage({
  title,
  children,
  refresh,
  showBack = true,
  action,
  menu,
  trailing,
  filter,
  filterMenu,
  search,
  inlineTitle = false,
  fixedTitle = false,
  tinted = false,
  onEndReached,
  floatingTitle,
  hero,
}: {
  title: string;
  /** A detail page: the title sits on the bar row instead of the large title. */
  inlineTitle?: boolean;
  /** H55: the tab title stays on one bar row, using Scanner's shared typography. */
  fixedTitle?: boolean;
  /** An opened item takes the help desk's wash; lists and settings keep the plain page, as Schedule. */
  tinted?: boolean;
  /** A detail's own title: once the large one scrolls away it takes the bar in two compact lines. */
  /** The detail's faint mark and the hue its state picks for the wash. */
  hero?: { tone: HelpTone };
  /**
   * A detail whose title is part of its content: once that title (its bottom edge at `at` from
   * the top of the content) has scrolled under the bar, `title` floats into the bar instead.
   */
  floatingTitle?: { title: string; subtitle?: string; end?: number };
  children: ReactNode;
  refresh?: () => Promise<void> | void;
  onEndReached?: () => void;
  showBack?: boolean;
  action?: HelpPageAction;
  menu?: HelpPageMenu;
  /** Android: the page's prominent labelled action in the bar, which iOS draws as a toolbar button. */
  trailing?: ReactNode;
  /** A persistent filter menu (Schedule's `FilterMenu`) beside the search. */
  filter?: ReactNode;
  filterMenu?: HelpFilterMenu;
  search?: { placeholder: string; onChange: (text: string) => void };
}) {
  const layout = useParticipantLayout(inlineTitle ? "detail" : "list");
  const bottom = useRouterTabBarScrollBottomInset();
  const barTitle = useBarTitleOptions(title);
  const glass = isRealLiquidGlassAvailable();
  const navigation = useNavigation();
  const searchPlaceholder = search?.placeholder;
  const onSearchChange = search?.onChange;
  // Glass: one setOptions carries the fixed header AND the native search, like Schedule
  // (a separate <Stack.Screen> would replace the fixed options with a large title, R032).
  useLayoutEffect(() => {
    if (!fixedTitle || !glass) return;
    navigation.setOptions({
      ...fixedScrollHeaderOptions(title, glass),
      // A tab root has nothing to go back to; a pushed page keeps the native back item.
      // Android draws its glass back circle as `headerLeft` instead (H55).
      headerBackVisible: process.env.EXPO_OS === "ios" && showBack,
      ...(searchPlaceholder !== undefined && onSearchChange && helpSearchSurface() === "native"
        ? {
            headerSearchBarOptions: {
              placeholder: searchPlaceholder,
              autoCapitalize: "none" as const,
              hideWhenScrolling: true,
              allowToolbarIntegration: false,
              placement: "integratedButton" as const,
              ...searchBarTextHandlers(onSearchChange),
            },
          }
        : {}),
    });
  }, [navigation, fixedTitle, title, glass, showBack, searchPlaceholder, onSearchChange]);
  // Android has no automatic content inset under a transparent bar: start below it, scroll
  // under it (H61).
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const barTop = process.env.EXPO_OS === "android" ? headerHeight : 0;
  // Only a user pull spins the control; background revalidation stays silent.
  const [pulling, setPulling] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // iOS reports the offset from under the transparent bar, so rest is minus the inset.
  const restOffset = process.env.EXPO_OS === "ios" ? headerHeight : 0;
  const {
    progress,
    ref: nameRef,
    update: revealTitle,
    shown: titleShown,
  } = useNameReveal(useBarCentreY());
  const scroll = useMemo(
    () => ({
      scrolled,
      titleShown,
      progress: floatingTitle ? progress : null,
      nameRef: floatingTitle ? nameRef : null,
    }),
    [scrolled, titleShown, progress, nameRef, floatingTitle],
  );
  const endReached = useEndReached(onEndReached);
  const only = menu && onlyItem(menu);
  return (
    <HelpScrollContext.Provider value={scroll}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {tinted ? <HelpBackdrop tone={hero?.tone} /> : null}
        <ScrollEdge>
          <ScrollView
            style={{ flex: 1 }}
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={
              refresh ? (
                <AppRefreshControl
                  refreshing={pulling}
                  onRefresh={() => {
                    setPulling(true);
                    void Promise.resolve(refresh()).finally(() => setPulling(false));
                  }}
                />
              ) : undefined
            }
            // A tinted page lets its wash run under the bar; only the content starts below it.
            contentContainerStyle={{ paddingTop: tinted ? 0 : barTop }}
            {...(onEndReached ? endReached : null)}
            onScroll={
              floatingTitle
                ? (event) => {
                    const offset = event.nativeEvent.contentOffset.y + restOffset;
                    setScrolled(offset > 8);
                    revealTitle();
                    if (onEndReached) endReached.onScroll(event);
                  }
                : onEndReached
                  ? endReached.onScroll
                  : undefined
            }
            scrollEventThrottle={16}
          >
            {/* The wash belongs to the whole page; only the content is bounded. */}
            {tinted ? <HelpHero tone={hero?.tone} /> : null}
            <View
              style={{
                ...layout.content,
                gap: space.xxl,
                paddingBottom: bottom + space.xxxl,
                paddingTop: space.lg + (tinted ? barTop : 0),
              }}
            >
              <HelpInk tinted={tinted}>
                {search && helpSearchSurface() === "inline" ? (
                  <SearchField placeholder={search.placeholder} onChange={search.onChange} />
                ) : null}
                {children}
              </HelpInk>
            </View>
          </ScrollView>
        </ScrollEdge>
        {scrolled && floatingTitle ? (
          <ScrollBarTitle
            title={floatingTitle.title}
            subtitle={floatingTitle.subtitle}
            progress={progress}
            end={floatingTitle.end ?? space.lg}
            backdrop={<HelpBackdrop tone={hero?.tone} />}
          />
        ) : null}
        {!fixedTitle || !glass ? (
          <Stack.Screen
            options={{
              // One header for every help desk page, as People (transparent, no headerStyle)
              // and Account (soft scroll edge): content scrolls under the bar.
              ...(fixedTitle
                ? fixedScrollHeaderOptions(title, glass)
                : inlineTitle
                  ? { title: floatingTitle ? "" : title, headerLargeTitle: false }
                  : barTitle),
              // Android draws its glass back circle as `headerLeft` instead (H55).
              headerBackVisible: process.env.EXPO_OS === "ios" && showBack,
              headerTransparent: true,
              // Android's default bar paints the page colour, a band above a tinted wash.
              ...(process.env.EXPO_OS === "android"
                ? { headerStyle: { backgroundColor: "transparent" } }
                : null),
              headerShadowVisible: false,
              headerLargeTitleShadowVisible: false,
              headerBlurEffect: "none",
              scrollEdgeEffects: { top: "soft" },
              headerShown: true,
              // R025: same native integrated search as Schedule; the control owns expansion and focus.
              ...(search && helpSearchSurface() === "native"
                ? {
                    headerSearchBarOptions: {
                      placeholder: search.placeholder,
                      autoCapitalize: "none" as const,
                      hideWhenScrolling: true,
                      allowToolbarIntegration: false,
                      placement: "integratedButton" as const,
                      ...searchBarTextHandlers(search.onChange),
                    },
                  }
                : {}),
              ...((action || menu || filter || filterMenu || trailing) && !glass
                ? {
                    headerRight: () => (
                      <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
                        {filter}
                        {filterMenu ? <HelpFilterControl filterMenu={filterMenu} /> : null}
                        {menu ? <HelpMenuButton menu={menu} /> : null}
                        {action ? (
                          <CircleButton
                            icon={action.icon}
                            label={action.label}
                            disabled={action.disabled}
                            size={48}
                            onPress={action.onPress}
                          />
                        ) : null}
                        {trailing}
                      </View>
                    ),
                  }
                : {}),
            }}
          />
        ) : null}
        {fixedTitle && glass ? (
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.View hidesSharedBackground>
              {screenTitleElement(title, { inPane: false, numberOfLines: 1 })}
            </Stack.Toolbar.View>
          </Stack.Toolbar>
        ) : null}
        {showBack ? <EntryBackToolbar fallback="/(tabs)/help-desk" /> : null}
        {(action || menu || filter || filterMenu) && glass ? (
          <Stack.Toolbar placement="right">
            {filter ? (
              <Stack.Toolbar.View hidesSharedBackground>
                {filter as ReactElement}
              </Stack.Toolbar.View>
            ) : null}
            {filterMenu ? (
              <Stack.Toolbar.View hidesSharedBackground separateBackground>
                <HelpFilterControl filterMenu={filterMenu} />
              </Stack.Toolbar.View>
            ) : null}
            {filterMenu ? <Stack.Toolbar.Spacer width={8} /> : null}
            {menu && only ? (
              <Stack.Toolbar.Button
                icon={only.icon}
                accessibilityLabel={only.title}
                onPress={only.onPress}
              />
            ) : menu ? (
              <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={menu.label}>
                {menu.items.map((item) => (
                  <Stack.Toolbar.MenuAction key={item.id} icon={item.icon} onPress={item.onPress}>
                    {item.title}
                  </Stack.Toolbar.MenuAction>
                ))}
              </Stack.Toolbar.Menu>
            ) : null}
            {action && menu ? <Stack.Toolbar.Spacer width={8} /> : null}
            {action ? (
              <Stack.Toolbar.Button
                variant="prominent"
                icon={action.icon}
                accessibilityLabel={action.label}
                disabled={action.disabled}
                onPress={action.onPress}
              />
            ) : null}
          </Stack.Toolbar>
        ) : null}
      </View>
    </HelpScrollContext.Provider>
  );
}

/** Text outside a grouped section: access notes and saved state. */
export function HelpText({
  children,
  secondary = false,
}: {
  children: ReactNode;
  secondary?: boolean;
}) {
  return (
    <Text
      selectable
      style={{
        ...type.subhead,
        color: secondary ? colors.secondaryLabel : colors.label,
        paddingHorizontal: space.lg,
      }}
    >
      {children}
    </Text>
  );
}

/** A borderless native field in a grouped row; the label is the placeholder, as in New project. */
export function HelpInput({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  disabled = false,
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        justifyContent: multiline ? "flex-start" : "center",
        minHeight: multiline ? 120 : 56,
        paddingHorizontal: space.lg,
        paddingVertical: multiline ? space.md : 0,
      }}
    >
      <TextInput
        accessibilityLabel={label}
        autoFocus={autoFocus}
        editable={!disabled}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={ink.tertiaryLabel}
        style={{
          ...type.body,
          color: ink.label,
          minHeight: 44,
          padding: 0,
          textAlignVertical: multiline ? "top" : "center",
        }}
        value={value}
      />
    </View>
  );
}

/**
 * Opens the shared category picker sheet for a form's selection. The sheet writes back through
 * the shared draft, which the form mirrors into its state.
 */
export function useTopicPicker({
  selected,
  onChange,
  maximum,
  allowAdd = false,
}: {
  selected: HelpTopic[];
  onChange: (topics: HelpTopic[]) => void;
  maximum: number;
  /** Eligible helpers may add a name to the catalog from the picker. */
  allowAdd?: boolean;
}) {
  const router = useRouter();
  const draft = useTopicSelection();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) onChange(draft.selected);
  }, [draft.selected, onChange]);
  return {
    open: () => {
      opened.current = true;
      seedTopicSelection(selected, maximum, allowAdd);
      router.push("/help-topics");
    },
  };
}

/** Opens the single-choice challenge sheet for a request, mirroring its draft into the form. */
export function useChallengePicker({
  selected,
  onChange,
}: {
  selected: HelpChallenge | null;
  onChange: (challenge: HelpChallenge | null) => void;
}) {
  const router = useRouter();
  const draft = useChallengeSelection();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) onChange(draft.selected);
  }, [draft.selected, onChange]);
  return {
    open: () => {
      opened.current = true;
      seedChallengeSelection(selected);
      router.push("/help-challenges");
    },
  };
}

/** One row for a catalog selection: the chosen names on the row, a chevron, the sheet on tap. */
export function TopicField({
  selected,
  onChange,
  maximum,
  allowAdd = false,
  disabled = false,
}: {
  selected: HelpTopic[];
  onChange: (topics: HelpTopic[]) => void;
  maximum: number;
  allowAdd?: boolean;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const picker = useTopicPicker({ selected, onChange, maximum, allowAdd });
  const names = selected.map((topic) => topic.name);
  return (
    <NavRow
      title={t("helpCategories")}
      value={names.length ? names.join(", ") : t(allowAdd ? "add" : "helpOther")}
      disabled={disabled}
      onPress={picker.open}
    />
  );
}

/** The queue's filter in the bar: Schedule's shared menu, identical on every tab. */
function HelpFilterControl({ filterMenu }: { filterMenu: HelpFilterMenu }) {
  return (
    <FilterMenu
      accessibilityLabel={filterMenu.label}
      active={filterMenu.active}
      items={filterMenu.items.map((item) => ({
        id: item.id,
        label: item.title,
        icon: item.icon,
        selected: !!item.selected,
        section: item.section,
        choice: item.choice,
        submenu: item.submenu,
        submenuIcon: item.submenuIcon,
        marksSelection: item.marksSelection,
        groupStart: item.groupStart,
      }))}
      onSelect={(id) => filterMenu.items.find((item) => item.id === id)?.onPress()}
    />
  );
}

function onlyItem(menu: HelpPageMenu) {
  return menu.items.length === 1 ? menu.items[0] : undefined;
}

/** The destinations where the bar has no Liquid Glass: the circle itself opens the popover. */
function HelpMenuButton({ menu }: { menu: HelpPageMenu }) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();
  const only = onlyItem(menu);
  if (only) {
    return (
      <CircleButton
        icon={only.icon as SymbolViewProps["name"]}
        label={only.title}
        size={48}
        onPress={only.onPress}
      />
    );
  }
  return (
    <>
      <View ref={trigger} collapsable={false}>
        <CircleButton icon="ellipsis" label={menu.label} size={48} onPress={open} />
      </View>
      <MenuPopover
        visible={visible}
        anchor={anchor}
        items={menu.items.map(({ id, title, icon }) => ({
          id,
          label: title,
          icon: typeof icon === "string" ? icon : undefined,
        }))}
        onSelect={(id) => {
          close();
          menu.items.find((item) => item.id === id)?.onPress();
        }}
        onClose={close}
      />
    </>
  );
}
