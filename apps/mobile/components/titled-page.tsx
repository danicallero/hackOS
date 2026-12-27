import { type Href, useNavigation, useRouter } from "expo-router";
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ScrollView, type ScrollViewProps, View, type ViewStyle } from "react-native";
import { usePullRefresh } from "@/components/app-refresh-control";
import { BarColumn, useBarColumnInset } from "@/components/bar-column";
import { BAR_ROW_HEIGHT, useBarTitleTop } from "@/components/floating-title";
import { GlassBackdrop, GlassBackdropContent } from "@/components/glass-backdrop";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  DrawnHeaderActions,
  type HeaderAction,
  HeaderActions,
  shownActions,
} from "@/components/header-actions";
import { EntryBackToolbar } from "@/components/header-back-button";
import { HeaderSearchRow, LegacyBackButton } from "@/components/native-ui";
import { safeBack } from "@/components/navigation";
import {
  BarRow,
  barItemsRoom,
  PageBarTitle,
  PageTitle,
  usePageTitle,
  usePageTop,
} from "@/components/page-title";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SearchField } from "@/components/search-field";
import { useLocale } from "@/lib/i18n";
import { type PaneBarItem, withBarGaps } from "@/lib/pane-header-items";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { useBarInSideColumn } from "@/lib/side-region";
import { headerSearchOptions } from "@/lib/use-header-search";
import { useEndReached } from "@/lib/use-infinite-list";
import { type TrueTopScrollable, useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors, space } from "@/theme";
import { isIPadAppOnMac } from "@/theme/apple-platform";
import { type ListPane, type ReadingColumn, useReadingColumn } from "@/theme/layout-participant";

export interface PageSearch {
  label: string;
  placeholder: string;
  query: string;
  onChange: (text: string) => void;
}

/** What a page that draws a list of its own spreads on it. */
export interface PageList {
  /** The page's title, for the list's header. */
  /** Null while the title stands in the bar. */
  title: ReactElement | null;
  column: ReadingColumn;
  /** Where the first line stands. */
  top: number;
  contentStyle: ViewStyle;
  scroll: Pick<
    ScrollViewProps,
    | "contentInsetAdjustmentBehavior"
    | "keyboardDismissMode"
    | "keyboardShouldPersistTaps"
    | "refreshControl"
    | "scrollEventThrottle"
    | "style"
  > &
    ReturnType<typeof useTrueTopScroll>["scrollProps"];
}

const NO_EDGES = { top: "hidden", bottom: "hidden", left: "hidden", right: "hidden" } as const;
const NO_ACTIONS: HeaderAction[] = [];
const NO_ITEMS: Exclude<PaneBarItem, { type: "spacing" }>[] = [];
const nothing = () => undefined;

/**
 * H55: a page whose first line is its title. It owns the title, the bar over it (back, buttons,
 * search and the small title) and the column the title and the rows stand in, so a screen hands over
 * its rows and no page can place its own. A loading, failed or empty page is still this page, with
 * that state as its rows.
 *
 * `children` as a function is for a virtualized list, which must be the only thing it returns: on
 * iOS the scroll view stays the first native child.
 */
export function TitledPage({
  title,
  backTitle = title,
  kind,
  subtitle,
  back,
  actions = NO_ACTIONS,
  paneItems = NO_ITEMS,
  search,
  grid,
  pane,
  onRefresh,
  onEndReached,
  scrollRef: ownRef,
  pinned,
  gap = space.lg,
  testID,
  scrollProps,
  children,
}: {
  title: string;
  /** What Back calls this page, for one whose title is a person's name or arrives late. */
  backTitle?: string;
  kind?: "page" | "name";
  /** Under the small title in the bar. */
  subtitle?: string;
  /**
   * A pushed page, and where back goes when nothing is below it. A panel that is not a route closes
   * itself instead.
   */
  back?: Href | (() => void);
  actions?: HeaderAction[];
  /** The same buttons for a `native` pane, whose bar is not the router's. */
  paneItems?: Exclude<PaneBarItem, { type: "spacing" }>[];
  search?: PageSearch;
  /** Cards that add columns instead of rows that widen. */
  grid?: boolean;
  /** This page is the list pane of a two-pane layout. */
  pane?: ListPane;
  onRefresh?: () => unknown;
  onEndReached?: () => void;
  scrollRef?: RefObject<TrueTopScrollable | null>;
  /**
   * For a list that pins headers of its own, which must stop under the bar: the content inset it
   * takes for that, or `band` where the platform has none and the list starts under a solid bar.
   */
  pinned?: number | "band";
  gap?: number;
  testID?: string;
  scrollProps?: Pick<
    ScrollViewProps,
    "accessibilityElementsHidden" | "importantForAccessibility" | "keyboardDismissMode"
  >;
  children: ReactNode | ((list: PageList) => ReactElement | null);
}) {
  const { t } = useLocale();
  const navigation = useNavigation();
  const router = useRouter();
  const glass = isRealLiquidGlassAvailable();
  const nativePane = pane === "native";
  const nativeBar = glass || nativePane;
  // H47: activating UIKit's integrated search crashes the iPad app on macOS.
  const nativeSearch = nativeBar && !isIPadAppOnMac();
  const barInColumn = useBarInSideColumn();
  const column = useReadingColumn({ pane, grid });
  const barInset = useBarColumnInset(column, !pane && !barInColumn);
  const pageTop = usePageTop();
  const bottomInset = useRouterTabBarBottomInset();
  const [searchOpen, setSearchOpen] = useState(false);
  const placeholder = nativeSearch ? search?.placeholder : undefined;
  const onSearch = useRef(search?.onChange);
  onSearch.current = search?.onChange;
  // The bar of a pane and the route's take turns: the field that appears goes on with the query.
  const query = useRef("");
  query.current = search?.query ?? "";

  const searchField = search && nativeBar && !nativeSearch ? search : undefined;
  const toggleSearch = useCallback(() => {
    if (searchOpen) onSearch.current?.("");
    setSearchOpen(!searchOpen);
  }, [searchOpen]);
  const toggleIcon = searchOpen ? "xmark" : "magnifyingglass";
  const toggleLabel = searchField && (searchOpen ? t("cancel") : searchField.label);

  const shown = nativePane ? paneItems : shownActions(actions).filter((item) => item !== "gap");
  // Beside a side column iOS stands its own items in the column and leaves ours in the bar.
  const inBar = barInColumn
    ? shown.filter((item) => typeof item === "object" && "control" in item).length
    : shown.length + (search ? 1 : 0);
  const place = { besideBarItems: barInColumn && inBar > 0 };
  const page = usePageTitle({ ...place, root: !back });
  const barTop = useBarTitleTop(place);
  const { onOffset } = page;
  const fieldOpen = Boolean(searchField && searchOpen);
  const inset = typeof pinned === "number" ? pinned : 0;
  const solidBar = pinned === "band";
  const band = solidBar || fieldOpen ? barTop + BAR_ROW_HEIGHT : 0;
  const top = Math.max(0, pageTop - inset - band);

  const scrollView = useRef<ScrollView>(null);
  const trueTop = useTrueTopScroll(ownRef ?? scrollView);
  const { onScroll: onTrueTopScroll } = trueTop.scrollProps;
  const onScroll = useCallback<typeof onTrueTopScroll>(
    (event) => {
      onTrueTopScroll(event);
      onOffset(event.nativeEvent.contentOffset.y + inset);
    },
    [inset, onTrueTopScroll, onOffset],
  );
  const end = useEndReached(onEndReached);
  const refreshControl = usePullRefresh(onRefresh ?? nothing, undefined, inset ? 0 : top);

  const goBack = useMemo(
    () =>
      back === undefined
        ? undefined
        : typeof back === "function"
          ? back
          : () => safeBack(router, back),
    [back, router],
  );
  useLayoutEffect(() => {
    navigation.setOptions(
      nativeBar
        ? {
            ...fixedScrollHeaderOptions(backTitle),
            ...(solidBar ? { scrollEdgeEffects: NO_EDGES } : null),
            ...(nativePane
              ? {
                  headerBackButtonDisplayMode: "minimal",
                  // The pane's own stack has nothing below it: Back leaves the route that holds it.
                  ...(goBack
                    ? {
                        unstable_headerLeftItems: () => [
                          {
                            type: "button" as const,
                            label: t("back"),
                            accessibilityLabel: t("back"),
                            icon: { type: "sfSymbol" as const, name: "chevron.left" as const },
                            onPress: goBack,
                          },
                        ],
                      }
                    : null),
                  unstable_headerRightItems: () =>
                    withBarGaps([
                      ...paneItems,
                      ...(toggleLabel
                        ? [
                            {
                              type: "button" as const,
                              label: toggleLabel,
                              accessibilityLabel: toggleLabel,
                              icon: { type: "sfSymbol" as const, name: toggleIcon },
                              onPress: toggleSearch,
                            } as const,
                          ]
                        : []),
                    ]),
                }
              : null),
            headerSearchBarOptions:
              placeholder === undefined
                ? undefined
                : headerSearchOptions(
                    placeholder,
                    (text) => onSearch.current?.(text),
                    () => query.current,
                    setSearchOpen,
                  ),
          }
        : { headerShown: false },
    );
  }, [
    nativeBar,
    nativePane,
    navigation,
    paneItems,
    solidBar,
    placeholder,
    backTitle,
    toggleIcon,
    toggleLabel,
    toggleSearch,
    goBack,
    t,
  ]);

  const buttonsRoom = barItemsRoom(inBar, nativeBar ? "native" : "drawn");
  const list: PageList = {
    title: page.inBar ? null : <PageTitle page={page} title={title} kind={kind} />,
    column,
    top,
    contentStyle: {
      ...column.content,
      flexGrow: 1,
      paddingBottom: Math.max(space.xxl, bottomInset + space.lg),
      paddingTop: top,
    },
    scroll: {
      ...trueTop.scrollProps,
      onScroll,
      contentInsetAdjustmentBehavior: "never",
      keyboardDismissMode: "on-drag",
      keyboardShouldPersistTaps: "handled",
      refreshControl: onRefresh ? refreshControl : undefined,
      style: { backgroundColor: colors.background, flex: 1 },
    },
  };

  const ownList = typeof children === "function" ? children(list) : undefined;
  const searching = !searchField && (searchOpen || (nativeBar && Boolean(search?.query)));
  return (
    <GlassBackdrop>
      <View style={{ backgroundColor: colors.background, flex: 1, paddingTop: band }}>
        {searchField && fieldOpen ? (
          <View style={[column.content, { paddingVertical: space.sm }]}>
            <SearchField
              autoFocus
              onChange={searchField.onChange}
              placeholder={searchField.placeholder}
              value={searchField.query}
            />
          </View>
        ) : null}
        {/* UIKit's marker aborts the app when it has no scroll view below it (H4, H55). */}
        <GlassBackdropContent>
          <ScrollEdge
            enabled={hasNativeScrollEdge() && !solidBar && ownList !== null}
            active={inset > 0 || page.scrolled}
          >
            {ownList !== undefined ? (
              // biome-ignore lint/complexity/noUselessFragments: a page whose list is not ready yet.
              (ownList ?? <></>)
            ) : (
              <ScrollView
                ref={(ownRef as RefObject<ScrollView | null> | undefined) ?? scrollView}
                {...list.scroll}
                {...scrollProps}
                onContentSizeChange={end.onContentSizeChange}
                onLayout={end.onLayout}
                onScroll={(event) => {
                  list.scroll.onScroll(event);
                  end.onScroll(event);
                }}
                contentContainerStyle={{ ...list.contentStyle, gap }}
                testID={testID}
              >
                {list.title}
                {children as ReactNode}
              </ScrollView>
            )}
          </ScrollEdge>
        </GlassBackdropContent>
        <PageBarTitle
          page={page}
          title={title}
          searching={searching}
          subtitle={subtitle}
          backdrop={null}
          besideBarItems={place.besideBarItems}
          column={column}
          back={Boolean(back)}
          solid={band > 0}
          systemEdge={inset > 0}
          // Beside a detail the route's own bar ends over the detail, not over this pane.
          end={
            glass && pane === "drawn"
              ? 0
              : buttonsRoom + (barInset ? column.lead - column.content.paddingHorizontal : 0)
          }
          padded
        />
        {nativePane ? null : glass ? (
          <>
            <BarColumn inset={barInset} />
            {back && typeof back !== "function" ? <EntryBackToolbar fallback={back} /> : null}
            <HeaderActions
              right={
                toggleLabel
                  ? [...actions, { icon: toggleIcon, label: toggleLabel, onPress: toggleSearch }]
                  : actions
              }
            />
          </>
        ) : (
          <BarRow column={column}>
            {search && searchOpen ? (
              <HeaderSearchRow
                cancelLabel={t("cancel")}
                onChange={search.onChange}
                onClose={() => {
                  setSearchOpen(false);
                  search.onChange("");
                }}
                placeholder={search.placeholder}
                value={search.query}
              />
            ) : (
              <>
                {goBack ? <LegacyBackButton onPress={goBack} /> : <View />}
                <DrawnHeaderActions
                  actions={[
                    ...actions,
                    search && {
                      icon: "magnifyingglass",
                      label: search.label,
                      onPress: () => setSearchOpen(true),
                    },
                  ]}
                />
              </>
            )}
          </BarRow>
        )}
      </View>
    </GlassBackdrop>
  );
}
