import { useRouter } from "expo-router";
import { useRef } from "react";
import { ScrollView, useColorScheme, View } from "react-native";
import { LargeTitleMargin } from "@/components/large-title-margin";
import {
  AndroidStatusBarScrim,
  InfoRow,
  ROW_ICON_INSET,
  Section,
  Separator,
} from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { OVERFLOW_TAB_ICON, OVERFLOW_TAB_LABEL_KEY, OVERFLOW_TAB_ROUTE } from "@/lib/overflow-tabs";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { useTabPresentation } from "@/lib/tab-presentation";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { useParticipantLayout } from "@/theme/layout-participant";

/** Only for a direct `/others` link; normal selections use the tab bar's menu. */
export function OthersHubScreen() {
  const readable = useParticipantLayout("list");
  useColorScheme();
  const router = useRouter();
  const { t } = useLocale();
  const androidTopInset = useAndroidTopInset();
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const scrollRef = useRef<ScrollView>(null);
  const { me } = useMeContext();
  const { overflow: ids } = useTabPresentation(me?.capabilities ?? [], {
    hasQueueItems: me?.hasQueueItems ?? false,
  });

  const trueTop = useTrueTopScroll(scrollRef);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scrollRef}
        {...trueTop.scrollProps}
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          gap: 20,
          ...readable.content,
          paddingBottom: Math.max(32, tabBarBottomInset + 16),
          paddingTop: 16 + androidTopInset,
        }}
      >
        <Section>
          {ids.map((id, index) => (
            <View key={id}>
              {index > 0 ? <Separator inset={ROW_ICON_INSET} /> : null}
              <InfoRow
                label={t(OVERFLOW_TAB_LABEL_KEY[id])}
                icon={OVERFLOW_TAB_ICON[id]}
                onPress={() => router.replace(OVERFLOW_TAB_ROUTE[id])}
              />
            </View>
          ))}
        </Section>
      </ScrollView>
      <LargeTitleMargin column={readable.content} />
      <AndroidStatusBarScrim />
    </View>
  );
}
