import { MASCOT_BACKGROUNDS } from "@hackos/shared/mascot-avatars";
import { nativeBuildVersion } from "expo-application";
import { useEffect } from "react";
import { Image, Linking, Platform, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";

import { AuthBackdrop } from "@/components/auth-backdrop";
import { AuthButton, AuthHeader, AuthScreen } from "@/components/auth-ui";
import { BACKDROP_INK } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { appVersionLabel } from "@/lib/app-version";
import { storeUrl } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { useApiModeSwitcher } from "@/lib/use-api-mode-switcher";
import { colors, radius, space, type } from "@/theme";

const MASCOT_SIZE = 168;
const mascot = require("@hackos/shared/assets/avatars/emilia-center.png");

/** The installed version and build, for the person and for support to read off a screenshot. */
const installedVersion = nativeBuildVersion
  ? `${appVersionLabel} (${nativeBuildVersion})`
  : appVersionLabel;

/** The cloud as overlapping circles `[x, y, r]`, and the two puffs that lead to it. */
const CLOUD = [
  [34, 42, 18],
  [54, 30, 22],
  [78, 36, 19],
  [88, 50, 14],
  [66, 54, 19],
  [42, 56, 16],
] as const;
const PUFFS = [
  [22, 76, 7],
  [10, 91, 4.5],
] as const;

/** Emilia, puzzled: an inked thought cloud like her own drawing, floating beside her head. */
function PuzzledMascot() {
  const reducedMotion = useReducedMotion();
  const float = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    float.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [float, reducedMotion]);

  const cloud = useAnimatedStyle(() => ({
    transform: [{ translateY: float.value * -6 }, { rotate: `${float.value * 5 - 2.5}deg` }],
  }));
  const ink = colors.onBackdropInverse as string;
  const paper = colors.onBackdrop as string;
  // Every outline first and every fill over them, so only the union's edge stays inked.
  const circles = [...CLOUD, ...PUFFS];

  return (
    <View accessible={false} style={{ paddingHorizontal: 64, paddingTop: 64 }}>
      <View
        style={{
          backgroundColor: MASCOT_BACKGROUNDS[0],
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
      <Animated.View style={[{ position: "absolute", right: 0, top: 0 }, cloud]}>
        <Svg width={112} height={100}>
          {circles.map(([cx, cy, r]) => (
            <Circle key={`ink-${cx}-${cy}`} cx={cx} cy={cy} r={r + 2.5} fill={ink} />
          ))}
          {circles.map(([cx, cy, r]) => (
            <Circle key={`fill-${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={paper} />
          ))}
          <G fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M51 33c1-12 21-12 20 0-1 7-10 7-10 15" strokeWidth={5} />
            <Path d="M61 58v.1" strokeWidth={6.5} />
            <Path d="M35 41c0-6 10-6 9 0-.5 3-4.5 3-4.5 7M39.5 55v.1" strokeWidth={3} />
            <Path
              d="M79 44c0-5 8-5 7.500 0-.5 2.500-3.500 2.500-3.500 5.500M83 56v.1"
              strokeWidth={2.5}
            />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Blocking screen shown once the API answers 426 `upgrade_required` (#999). */
export function UpgradeRequiredScreen() {
  const { t } = useLocale();
  const revealDeveloperMode = useApiModeSwitcher();
  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <AuthBackdrop markSide="right" />
      <AuthScreen backdrop scrollable={false}>
        <View style={{ alignItems: "center", gap: space.xxl }}>
          <PuzzledMascot />
          <AuthHeader title={t("upgradeRequiredTitle")} description={t("upgradeRequiredBody")} />
        </View>
        <View style={{ gap: space.md }}>
          <AuthButton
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
                color: BACKDROP_INK.tertiaryLabel,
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
    </View>
  );
}
