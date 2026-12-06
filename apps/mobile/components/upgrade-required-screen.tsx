import { MASCOT_BACKGROUNDS } from "@hackos/shared/mascot-avatars";
import { nativeApplicationVersion, nativeBuildVersion } from "expo-application";
import { Image, Linking, Platform, Text, View } from "react-native";

import { AuthButton, AuthHeader, AuthScreen } from "@/components/auth-ui";
import { storeUrl } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space, type } from "@/theme";

const MASCOT_SIZE = 132;
const mascot = require("@hackos/shared/assets/avatars/emilia-center.png");

/** The installed version, for the person and for support to read off a screenshot. */
function installedVersion(): string | null {
  if (!nativeApplicationVersion) return null;
  return nativeBuildVersion
    ? `${nativeApplicationVersion} (${nativeBuildVersion})`
    : nativeApplicationVersion;
}

/** Blocking screen shown once the API answers 426 `upgrade_required` (#999). */
export function UpgradeRequiredScreen() {
  const { t } = useLocale();
  const version = installedVersion();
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
        {version ? (
          <Text
            selectable
            style={{
              color: colors.secondaryLabel,
              fontSize: type.compact.fontSize,
              fontVariant: ["tabular-nums"],
              textAlign: "center",
            }}
          >
            hackOS {version}
          </Text>
        ) : null}
      </View>
    </AuthScreen>
  );
}
