import { useRouter } from "expo-router";
import Stack from "expo-router/stack";
import {
  createContext,
  type ReactElement,
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Platform, ScrollView, View } from "react-native";
import { usePullRefresh } from "@/components/app-refresh-control";
import { BarColumn, usePageBarInset } from "@/components/bar-column";
import { GlassBackdrop, GlassBackdropContent } from "@/components/glass-backdrop";
import {
  DrawnHeaderActions,
  type HeaderFilter,
  type HeaderIcon,
} from "@/components/header-actions";
import { EntryBackToolbar } from "@/components/header-back-button";
import { InfoRow } from "@/components/native-ui";
import { transparentDetailHeaderOptions } from "@/components/navigation";
import {
  PageBarTitle,
  type PageTitleState,
  usePageTitle,
  usePageTop,
} from "@/components/page-title";
import { ScrollEdge } from "@/components/scroll-edge";
import { useScrollBleed } from "@/components/side-bleed";
import { TitledPage } from "@/components/titled-page";
import { seedChallengeSelection, useChallengeSelection } from "@/lib/help-challenge-selection";
import type { HelpChallenge, HelpTopic } from "@/lib/help-desk";
import { seedTopicSelection, useTopicSelection } from "@/lib/help-topic-selection";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { colors, space } from "@/theme";
import { useReadingColumn } from "@/theme/layout-participant";
import { HelpBackdrop, HelpHero, HelpInk, HelpMesh, type HelpTone } from "./surface";

const HELP_DESK = "/(tabs)/help-desk";

export interface HelpPageMenu {
  label: string;
  items: { id: string; title: string; icon: HeaderIcon; selected?: boolean; onPress: () => void }[];
}

export interface HelpPageAction {
  icon: "plus" | "hand.raised";
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

/** H61-H67: a list or a setting of the help desk. */
export function HelpPage({
  title,
  children,
  refresh,
  showBack = true,
  action,
  menu,
  filter,
  search,
  onEndReached,
}: {
  title: string;
  children: ReactNode;
  refresh?: () => Promise<void> | void;
  onEndReached?: () => void;
  showBack?: boolean;
  action?: HelpPageAction;
  menu?: HelpPageMenu;
  filter?: HeaderFilter["filter"];
  search?: { placeholder: string; onChange: (text: string) => void };
}) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const only = menu?.items.length === 1 ? menu.items[0] : undefined;
  return (
    <TitledPage
      title={title}
      back={showBack ? HELP_DESK : undefined}
      gap={space.xxl}
      onRefresh={refresh}
      onEndReached={onEndReached}
      search={
        search && {
          label: t("scheduleSearch"),
          placeholder: search.placeholder,
          query,
          onChange: (text) => {
            setQuery(text);
            search.onChange(text);
          },
        }
      }
      actions={[
        filter && { filter },
        filter && "gap",
        only && { icon: only.icon, label: only.title, onPress: only.onPress },
        menu && !only && { icon: "ellipsis", label: menu.label, menu: menu.items },
        action && menu && "gap",
        action && { ...action, prominent: true },
      ]}
    >
      {children}
    </TitledPage>
  );
}

const RequestPageContext = createContext<PageTitleState | null>(null);

export function useRequestPage(): PageTitleState {
  const page = useContext(RequestPageContext);
  if (!page) throw new Error("useRequestPage must be inside HelpRequestPage");
  return page;
}

/** H61, H66: an opened request. It takes the help desk's wash; the lists keep the plain page. */
export function HelpRequestPage({
  title,
  subtitle,
  tone,
  barEnd = space.lg,
  besideBarItems,
  barAnchor,
  refresh,
  trailing,
  children,
}: {
  title: string;
  subtitle?: string;
  tone: HelpTone;
  /** What the bar's own buttons take from the small title. */
  barEnd?: number;
  besideBarItems?: boolean;
  /** A point under the bar's trailing buttons, for a popover that one of them opens. */
  barAnchor?: Ref<View>;
  refresh: () => Promise<void> | void;
  trailing?: ReactElement;
  children: ReactNode;
}) {
  const column = useReadingColumn();
  const bleed = useScrollBleed();
  const bottom = useRouterTabBarScrollBottomInset();
  const top = usePageTop();
  const barInset = usePageBarInset();
  const page = usePageTitle({ besideBarItems });
  const refreshControl = usePullRefresh(refresh, undefined, top);
  return (
    <RequestPageContext.Provider value={page}>
      <GlassBackdrop>
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <GlassBackdropContent>
            <HelpBackdrop tone={tone} />
            {/* The system's edge is of one colour, which draws a stripe over a wash; the bar title's band has the wash. */}
            <ScrollEdge active={false}>
              <ScrollView
                style={{ flex: 1, ...bleed.scroll }}
                contentInsetAdjustmentBehavior="never"
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                refreshControl={refreshControl}
                contentContainerStyle={bleed.content}
                onScroll={(event) => page.onOffset(event.nativeEvent.contentOffset.y)}
                scrollEventThrottle={16}
              >
                {/* The wash belongs to the whole page; only the content is bounded. */}
                <HelpHero tone={tone} />
                <View
                  style={{
                    ...column.content,
                    gap: space.xxl,
                    paddingBottom: bottom + space.xxxl,
                    paddingTop: top,
                  }}
                >
                  <HelpInk tinted>{children}</HelpInk>
                </View>
              </ScrollView>
            </ScrollEdge>
          </GlassBackdropContent>
          <PageBarTitle
            page={page}
            title={title}
            subtitle={subtitle}
            column={column}
            back
            end={barEnd + barInset - column.content.paddingHorizontal}
            besideBarItems={besideBarItems}
            padded
            backdrop={<HelpBackdrop tone={tone} />}
            hero={<HelpMesh tone={tone} />}
          />
          <View
            ref={barAnchor}
            collapsable={false}
            pointerEvents="none"
            style={{ height: 1, position: "absolute", right: space.lg, top, width: 44 }}
          />
          <Stack.Screen
            options={{
              ...transparentDetailHeaderOptions,
              title,
              // Android draws its glass back circle as `headerLeft` instead (H55).
              headerBackVisible: Platform.OS === "ios",
              scrollEdgeEffects: { top: "hidden" },
              ...(trailing
                ? {
                    headerRight: () => (
                      <DrawnHeaderActions actions={[{ id: "trailing", control: trailing }]} />
                    ),
                  }
                : null),
            }}
          />
          <BarColumn inset={barInset} />
          <EntryBackToolbar fallback={HELP_DESK} />
        </View>
      </GlassBackdrop>
    </RequestPageContext.Provider>
  );
}

/** The sheet writes back through the shared draft, which the form mirrors into its state. */
export function useTopicPicker({
  selected,
  onChange,
  maximum,
  allowAdd = false,
}: {
  selected: HelpTopic[];
  onChange: (topics: HelpTopic[]) => void;
  maximum: number;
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
    <InfoRow
      label={t("helpCategories")}
      value={names.length ? names.join(", ") : t(allowAdd ? "add" : "helpOther")}
      disabled={disabled}
      onPress={picker.open}
    />
  );
}
