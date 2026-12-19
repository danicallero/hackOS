import { useNavigation, useSegments } from "expo-router";
import { useLayoutEffect } from "react";
import { useColorScheme, View } from "react-native";

import { OpaqueRouterTabs, tabLabelKeyForSegment } from "@/components/opaque-router-tabs";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";

/**
 * H8/H55: a tab-level back (the dock swipe, `safeBack` at a tab root, Android
 * back) returns to the tab router's first route. Expo Router sorts unnamed
 * routes by length, which made the hidden `scan` route first; Schedule is the
 * one destination every account sees.
 */
export const unstable_settings = { initialRouteName: "schedule" };

/**
 * H55: one custom router tab bar on every iOS and Android surface. Five
 * destinations fit directly; `Others` is a separate native menu circle only
 * when the capability-driven navigation set is larger than that budget.
 *
 * The overflow entries are pseudo-tabs, not ordinary stack links. Their
 * replace/no-op contract lives in `OpaqueRouterTabs` and
 * `lib/operations-navigation.ts`, so selecting a different overflow section
 * never accumulates duplicate screens.
 */
export default function TabLayout() {
  useColorScheme();
  const { me, loading: meLoading } = useMeContext();
  const capabilities = me?.capabilities ?? [];
  const { t } = useLocale();
  const navigation = useNavigation();
  // Typed routes narrow this to the layout's own segment; the child is read at runtime.
  const segments: readonly string[] = useSegments();
  const labelKey = segments[0] === "(tabs)" ? tabLabelKeyForSegment(segments[1]) : undefined;

  // The root stack titles a pushed detail's back item (and its long-press
  // menu) after this screen; without a title it falls back to the route
  // group's name, "(tabs)". Name it after the active tab instead. The
  // segments are the whole app's: while a detail is pushed over the tabs they
  // name that detail, so the tab's name is kept rather than cleared.
  useLayoutEffect(() => {
    if (labelKey) navigation.setOptions({ title: t(labelKey) });
  }, [navigation, labelKey, t]);

  // Keep the initial loading guard: mounting the router before the profile is
  // known would register a participant tab set and then change it underneath
  // the selected route when capabilities arrive.
  if (meLoading && !me) return null;
  if (!me?.hasEventAccess) return null;

  return (
    <View style={{ flex: 1 }}>
      <OpaqueRouterTabs
        capabilities={capabilities}
        hasQueueItems={me.hasQueueItems}
        account={{
          userId: me.id,
          name: [me.name, me.surname].filter(Boolean).join(" ") || me.email,
          image: me.image,
        }}
      />
    </View>
  );
}
