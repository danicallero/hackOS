import { type Href, useNavigation, useRouter } from "expo-router";
import { type ReactElement, useLayoutEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  DrawnHeaderActions,
  type HeaderAction,
  HeaderActions,
  headerTitle,
} from "@/components/header-actions";
import { EntryBackToolbar } from "@/components/header-back-button";
import { LargeTitleMargin, type TitleColumn } from "@/components/large-title-margin";
import { LegacyBackButton, LegacyScreenHeader } from "@/components/native-ui";
import { safeBack } from "@/components/navigation";
import { useBarTitleOptions } from "@/lib/bar-title";
import { useLocale } from "@/lib/i18n";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { headerSearchOptions } from "@/lib/use-header-search";
import { colors, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

export interface ListSearch {
  label: string;
  placeholder: string;
  query: string;
  onChange: (text: string) => void;
}

function CollapsedTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View accessible accessibilityRole="header" style={{ alignItems: "center" }}>
      <Text
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        numberOfLines={1}
        style={{ color: colors.label, ...type.headline }}
      >
        {title}
      </Text>
      <Text
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        numberOfLines={1}
        style={{ color: colors.secondaryLabel, ...type.caption }}
      >
        {subtitle}
      </Text>
    </View>
  );
}

/**
 * H55: the header of a screen that is a list. The system's bar where it draws Liquid Glass; the
 * app's own on Android and iOS 18, so the title, the circles and the search are the same on every
 * list. Render it before the list, which stays the screen's first native child on glass.
 */
export function ListScreenHeader({
  title,
  subtitle,
  titleElement,
  actions = [],
  back,
  column,
  search,
}: {
  title: string;
  /**
   * Under the title of a pushed page's glass bar. UIKit draws it beside a large title too, so pass
   * it only once the list has scrolled past that one.
   */
  subtitle?: string;
  /** Replaces the text of the title on a glass bar. */
  titleElement?: ReactElement;
  actions?: HeaderAction[];
  search?: ListSearch;
} & (
  | {
      /** Where back goes when nothing is below. */
      back: Href;
      /** What the rows stand in, so the large title starts on their line. */
      column: TitleColumn;
    }
  /** A tab's root keeps its title fixed. */
  | { back?: undefined; column?: undefined }
)) {
  const { t } = useLocale();
  const navigation = useNavigation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const androidTopInset = useAndroidTopInset();
  const barTitle = useBarTitleOptions(title);
  const glass = isRealLiquidGlassAvailable();
  const [searchOpen, setSearchOpen] = useState(false);
  const pushed = back !== undefined;
  const searchable = search !== undefined;
  const placeholder = search?.placeholder;
  const onSearch = useRef(search?.onChange);
  onSearch.current = search?.onChange;

  useLayoutEffect(() => {
    if (!glass) {
      navigation.setOptions({ headerShown: false });
      return;
    }
    navigation.setOptions({
      ...(pushed
        ? {
            headerShown: true,
            headerTransparent: true,
            headerBlurEffect: "none",
            headerLargeTitleShadowVisible: false,
            headerShadowVisible: false,
            scrollEdgeEffects: { top: subtitle ? "hard" : "soft" },
            ...barTitle,
            headerTitle: subtitle
              ? () => <CollapsedTitle title={title} subtitle={subtitle} />
              : undefined,
          }
        : fixedScrollHeaderOptions(title)),
      headerSearchBarOptions:
        placeholder === undefined
          ? undefined
          : headerSearchOptions(placeholder, (text) => onSearch.current?.(text)),
    });
  }, [barTitle, glass, navigation, placeholder, pushed, subtitle, title]);

  if (glass)
    return (
      <>
        {pushed ? <EntryBackToolbar fallback={back} /> : null}
        <HeaderActions
          left={
            pushed
              ? undefined
              : [titleElement ? { id: "title", control: titleElement } : headerTitle(title)]
          }
          right={actions}
        />
        {column ? <LargeTitleMargin column={column} /> : null}
      </>
    );
  return (
    <LegacyScreenHeader
      actions={<DrawnHeaderActions actions={actions} />}
      cancelLabel={t("cancel")}
      leading={pushed ? <LegacyBackButton onPress={() => safeBack(router, back)} /> : undefined}
      onCloseSearch={() => {
        setSearchOpen(false);
        search?.onChange("");
      }}
      onOpenSearch={() => setSearchOpen(true)}
      onSearchQueryChange={(text) => search?.onChange(text)}
      searchEnabled={searchable}
      searchLabel={search?.label ?? ""}
      searchOpen={searchOpen}
      searchPlaceholder={search?.placeholder ?? ""}
      searchQuery={search?.query ?? ""}
      title={title}
      topInset={process.env.EXPO_OS === "ios" ? insets.top : androidTopInset}
    />
  );
}
