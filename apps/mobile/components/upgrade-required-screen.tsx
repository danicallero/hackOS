import { MASCOT_BACKGROUNDS } from "@hackos/shared/mascot-avatars";
import { nativeBuildVersion } from "expo-application";
import { Image, Linking, Platform, Text, View } from "react-native";

import { AuthButton, AuthHeader, AuthScreen } from "@/components/auth-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { appVersionLabel } from "@/lib/app-version";
import { storeUrl } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { useApiModeSwitcher } from "@/lib/use-api-mode-switcher";
import { colors, radius, space, type } from "@/theme";

const MASCOT_SIZE = 132;
const mascot = require("@hackos/shared/assets/avatars/emilia-center.png");

/** The installed version and build, for the person and for support to read off a screenshot. */
const installedVersion = nativeBuildVersion
  ? `${appVersionLabel} (${nativeBuildVersion})`
  : appVersionLabel;

/** Blocking screen shown once the API answers 426 `upgrade_required` (#999). */
export function UpgradeRequiredScreen() {
  const { t } = useLocale();
  const revealDeveloperMode = useApiModeSwitcher();
  return (
    <AuthScreen scrollable={false}>
      <View style={{ alignItems: "center", gap: space.xxl }}>
        <View
          accessible={false}
          style={{
            backgroundColor: MASCOT_BACKGROUNDS[0],
            borderCurve: "continuous",
            borderRadius: radius.full,
            height: MASCOT_SIZE,
            overflow: "hidden",
            width: MASCOT_SIZE,
          }}
        >
          <Image
            accessibilityElementsHidden
            importantForAccessibility="no"
            source={mascot}
            style={{ height: MASCOT_SIZE, width: MASCOT_SIZE }}
          />
        </View>
        <AuthHeader title={t("upgradeRequiredTitle")} description={t("upgradeRequiredBody")} />
      </View>
      <View style={{ gap: space.md }}>
        <AuthButton
          capsule
          label={t("upgradeRequiredAction")}
          onPress={() => void Linking.openURL(storeUrl(Platform.OS))}
          testID="upgrade-required-action"
        />
        <PressableFeedback
          accessibilityLabel={installedVersion}
          feedback="opacity"
          hitSlop={10}
          onPress={revealDeveloperMode}
          style={{ alignSelf: "center", padding: space.xs }}
          testID="upgrade-required-version"
        >
          <Text
            style={{
              color: colors.secondaryLabel,
              fontSize: type.compact.fontSize,
              fontVariant: ["tabular-nums"],
              textAlign: "center",
            }}
          >
            {installedVersion}
          </Text>
        </PressableFeedback>
      </View>
    </AuthScreen>
  );
}
