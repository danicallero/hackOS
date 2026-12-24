import { type Href, useNavigation, useRouter } from "expo-router";
import { type ReactElement, useLayoutEffect, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  DrawnHeaderActions,
  type HeaderAction,
  HeaderActions,
  headerTitle,
} from "@/components/header-actions";
import { EntryBackToolbar } from "@/components/header-back-button";
import { LegacyBackButton, LegacyScreenHeader } from "@/components/native-ui";
import { safeBack } from "@/components/navigation";
import { useBarTitleOptions } from "@/lib/bar-title";
import { useLocale } from "@/lib/i18n";
import { fixedScrollHeaderOptions } from "@/lib/screen-header-options";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { searchBarTextHandlers } from "@/lib/use-header-search";

export interface ListSearch {
  label: string;
  placeholder: string;
  query: string;
  onChange: (text: string) => void;
}

/**
 * H55: the header of a screen that is a list. The system's bar where it draws Liquid Glass; the
 * app's own on Android and iOS 18, so the title, the circles and the search are the same on every
 * list. Render it before the list, which stays the screen's first native child on glass.
 */
export function ListScreenHeader({
  title,
  titleElement,
  actions = [],
  back,
  search,
}: {
  title: string;
  /** Replaces the text of the title on a glass bar. */
  titleElement?: ReactElement;
  actions?: HeaderAction[];
  /** Where back goes when nothing is below. A tab's root has none and keeps its title fixed. */
  back?: Href;
  search?: ListSearch;
}) {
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
            scrollEdgeEffects: { top: "soft" },
            ...barTitle,
          }
        : fixedScrollHeaderOptions(title)),
      headerSearchBarOptions: searchable
        ? {
            placeholder,
            autoCapitalize: "none",
            hideWhenScrolling: true,
            allowToolbarIntegration: false,
            placement: "integratedButton",
            ...searchBarTextHandlers((text) => onSearch.current?.(text)),
          }
        : undefined,
    });
  }, [barTitle, glass, navigation, placeholder, pushed, searchable, title]);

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
