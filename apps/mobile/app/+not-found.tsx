import { Stack } from "expo-router";
import { ScrollView } from "react-native";

import { ScreenState } from "@/components/screen-state";
import { useLocale } from "@/lib/i18n";
import { colors } from "@/theme";

export default function NotFoundScreen() {
  const { t } = useLocale();

  return (
    <>
      <Stack.Screen options={{ title: t("screenNotFoundHeader") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ flexGrow: 1 }}
        style={{ backgroundColor: colors.background }}
      >
        <ScreenState notFound icon="questionmark.circle" title={t("screenNotFoundTitle")} />
      </ScrollView>
    </>
  );
}
