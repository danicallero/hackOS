import { useRouter } from "expo-router";
import { useColorScheme, View } from "react-native";
import { InfoRow, ROW_ICON_INSET, Section, Separator } from "@/components/native-ui";
import { TitledPage } from "@/components/titled-page";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { OVERFLOW_TAB_ICON, OVERFLOW_TAB_LABEL_KEY, OVERFLOW_TAB_ROUTE } from "@/lib/overflow-tabs";
import { useTabPresentation } from "@/lib/tab-presentation";

/** Only for a direct `/others` link; normal selections use the tab bar's menu. */
export function OthersHubScreen() {
  useColorScheme();
  const router = useRouter();
  const { t } = useLocale();
  const { me } = useMeContext();
  const { overflow: ids } = useTabPresentation(me?.capabilities ?? [], {
    hasQueueItems: me?.hasQueueItems ?? false,
  });

  return (
    <TitledPage title={t("tabOthers")}>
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
    </TitledPage>
  );
}
