import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AlbumCount, RING_MS } from "@/components/album-count";
import { Burst } from "@/components/burst";
import { Logo, logoCorner } from "@/components/company-logo";
import { TapSurface } from "@/components/pressable-feedback";
import { useColorScheme } from "@/components/useColorScheme";
import { WindowModal } from "@/components/window-modal";
import type { DiarySponsor } from "@/lib/diary";
import type { CollectionStep } from "@/lib/diary-sponsors";
import { haptic } from "@/lib/haptics";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import { useLocale } from "@/lib/i18n";
import { useCompanyLogoTint } from "@/lib/image-tint";
import { colors, space, type } from "@/theme";

export interface CompanyCelebrationTarget {
  key: number;
  sponsor: Pick<DiarySponsor, "enterpriseId" | "name" | "logoUrl" | "logoNegativeUrl">;
  /** The count it moves; without one the overlay only says it was added. */
  step: CollectionStep | null;
}

const LOGO = 188;
const FADE_IN_MS = 160;
const FADE_OUT_MS = 320;
const FALL_MS = 340;
const LAND_MS = 240 + FALL_MS;
const COUNT_MS = LAND_MS + 420;
const TOTAL_MS = 2900;
/** The last company of the album stays for its second burst. */
const COMPLETE_MS = 3900;
const REDUCED_MS = 1600;

/**
 * #935: `onCovered` fires once the screen is hidden, so the company page is already open when the
 * overlay fades.
 */
export function CompanyCelebration({
  target,
  onDone,
  onCovered,
  inline = false,
}: {
  target: CompanyCelebrationTarget | null;
  onDone: () => void;
  onCovered?: () => void;
  inline?: boolean;
}) {
  if (inline) {
    return target ? (
      <View style={{ bottom: 0, left: 0, position: "absolute", right: 0, top: 0 }}>
        <CompanyScene key={target.key} target={target} onDone={onDone} onCovered={onCovered} />
      </View>
    ) : null;
  }
  return (
    <WindowModal
      visible={target !== null}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onDone}
    >
      {target ? (
        <CompanyScene key={target.key} target={target} onDone={onDone} onCovered={onCovered} />
      ) : null}
    </WindowModal>
  );
}

function rgb(color: string | null): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? "");
  if (!match) return NO_PHOTO_TINT;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function CompanyScene({
  target,
  onDone,
  onCovered,
}: {
  target: CompanyCelebrationTarget;
  onDone: () => void;
  onCovered?: () => void;
}) {
  const { t } = useLocale();
  const dark = useColorScheme() === "dark";
  const reduceMotion = useReducedMotion();
  const { sponsor } = target;
  const tint = useCompanyLogoTint(sponsor, dark);
  const [r, g, b] = rgb(tint.color);
  const { step } = target;
  const completes = step !== null && step.before < step.total && step.collected >= step.total;
  const [counted, setCounted] = useState(reduceMotion);
  const message = [
    sponsor.name,
    t("companyCollected"),
    step &&
      t("diaryCompaniesProgress", {
        collected: String(step.collected),
        total: String(step.total),
      }),
  ]
    .filter(Boolean)
    .join(". ");

  const fade = useSharedValue(0);
  const wash = useSharedValue(0);
  const fall = useSharedValue(reduceMotion ? 1 : 0);
  const hit = useSharedValue(1);
  const burst = useSharedValue(0);
  const cheer = useSharedValue(0);
  const label = useSharedValue(reduceMotion ? 1 : 0);
  const bump = useSharedValue(1);
  const finished = useRef(false);
  const covered = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onCoveredRef = useRef(onCovered);
  onCoveredRef.current = onCovered;
  const cover = useRef(() => {
    if (covered.current) return;
    covered.current = true;
    onCoveredRef.current?.();
  }).current;
  const finish = useRef(() => {
    if (finished.current) return;
    finished.current = true;
    cover();
    onDoneRef.current();
  }).current;

  // The wash fades in once the logo color is known, and not at all if it never is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: shared values are stable.
  useEffect(() => {
    wash.value = withTiming(1, { duration: 500, reduceMotion: ReduceMotion.Never });
  }, [tint.settled]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: shared values are stable; the key remounts per celebration.
  useEffect(() => {
    const total = reduceMotion ? REDUCED_MS : completes ? COMPLETE_MS : TOTAL_MS;
    fade.value = withSequence(
      ReduceMotion.Never,
      withTiming(1, { duration: FADE_IN_MS, reduceMotion: ReduceMotion.Never }),
      withDelay(
        total - FADE_IN_MS - FADE_OUT_MS,
        withTiming(0, { duration: FADE_OUT_MS, reduceMotion: ReduceMotion.Never }),
        ReduceMotion.Never,
      ),
    );
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (delay: number, play: () => void) => timers.push(setTimeout(play, delay));
    if (!reduceMotion) {
      const spring = { damping: 11, stiffness: 220 };
      const out = (duration: number) => ({ duration, easing: Easing.out(Easing.cubic) });
      // It speeds up until it touches the page, like a sticker pressed down.
      fall.value = withDelay(
        LAND_MS - FALL_MS,
        withTiming(1, { duration: FALL_MS, easing: Easing.in(Easing.cubic) }),
      );
      hit.value = withDelay(
        LAND_MS,
        withSequence(withTiming(0.92, { duration: 70 }), withSpring(1, spring)),
      );
      burst.value = withDelay(LAND_MS, withTiming(1, out(900)));
      label.value = withDelay(LAND_MS + 80, withTiming(1, out(320)));
      at(LAND_MS, () => void haptic("medium"));
      if (step && step.collected > step.before) {
        bump.value = withDelay(
          COUNT_MS,
          withSequence(withTiming(1.14, { duration: 120 }), withSpring(1, spring)),
        );
        at(COUNT_MS, () => {
          setCounted(true);
          void haptic("light");
        });
      }
      if (completes) {
        cheer.value = withDelay(COUNT_MS + RING_MS, withTiming(1, out(1300)));
        at(COUNT_MS + RING_MS, () => void haptic("success"));
      }
    }
    at(FADE_IN_MS + 60, cover);
    at(total, finish);
    void AccessibilityInfo.announceForAccessibility(message);
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  const scrim = useAnimatedStyle(() => ({ opacity: fade.value }));
  // The page takes the company's colour as the logo lands.
  const washStyle = useAnimatedStyle(() => ({ opacity: wash.value * (0.45 + 0.55 * fall.value) }));
  const slotStyle = useAnimatedStyle(() => ({ transform: [{ scale: hit.value }] }));
  const logoStyle = useAnimatedStyle(() => ({
    // The fall starts slowly: a plain fade would leave a ghost hanging over most of it.
    opacity: Math.min(1, fall.value * 40),
    transform: [
      { translateY: (1 - fall.value) * -72 },
      { rotate: `${(1 - fall.value) * -14}deg` },
      { scale: (1 + (1 - fall.value) * 0.7) * hit.value },
    ],
  }));
  const shockStyle = useAnimatedStyle(() => ({
    opacity: burst.value > 0 ? (1 - burst.value) * 0.8 : 0,
    transform: [{ scale: 1 + burst.value * 0.5 }],
  }));
  const countStyle = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: label.value,
    transform: [{ translateY: (1 - label.value) * 14 }],
  }));

  return (
    <TapSurface
      testID="company-celebration"
      accessibilityRole="button"
      accessibilityLabel={message}
      onPress={finish}
      style={{ flex: 1 }}
    >
      <Animated.View
        pointerEvents="none"
        style={[{ backgroundColor: colors.background, flex: 1 }, scrim]}
      >
        <Animated.View
          style={[
            {
              bottom: 0,
              experimental_backgroundImage: `linear-gradient(to bottom, rgba(${r},${g},${b},${dark ? 0.5 : 0.62}) 0%, rgba(${r},${g},${b},0) 70%)`,
              left: 0,
              position: "absolute",
              right: 0,
              top: 0,
            },
            washStyle,
          ]}
        />
        <View style={{ alignItems: "center", flex: 1, gap: space.xxl, justifyContent: "center" }}>
          <View
            style={{ alignItems: "center", height: LOGO, justifyContent: "center", width: LOGO }}
          >
            {reduceMotion ? null : (
              <>
                <Animated.View style={[{ position: "absolute" }, slotStyle]}>
                  <Logo flat muted profile={sponsor} size={LOGO} />
                </Animated.View>
                <Animated.View
                  testID="company-celebration-burst"
                  style={[
                    {
                      borderColor: `rgb(${r},${g},${b})`,
                      borderCurve: "continuous",
                      borderRadius: logoCorner(LOGO),
                      borderWidth: 3,
                      height: LOGO,
                      position: "absolute",
                      width: LOGO,
                    },
                    shockStyle,
                  ]}
                />
                <Burst
                  progress={burst}
                  from={LOGO * 0.5}
                  reach={LOGO * 1.05}
                  size={18}
                  tints={[`rgb(${r},${g},${b})`, colors.accentText]}
                />
                {completes ? (
                  <Burst
                    progress={cheer}
                    from={LOGO * 0.5}
                    reach={LOGO * 1.3}
                    size={24}
                    tints={[colors.success, colors.accentText]}
                  />
                ) : null}
              </>
            )}
            <Animated.View style={logoStyle}>
              <Logo profile={sponsor} size={LOGO} />
            </Animated.View>
          </View>
          <Animated.View
            style={[{ alignItems: "center", gap: 6, paddingHorizontal: 32 }, labelStyle]}
          >
            <Text
              dynamicTypeRamp="title2"
              style={{
                color: colors.label,
                fontSize: type.title2.fontSize,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              {sponsor.name}
            </Text>
            {step ? (
              <Animated.View style={countStyle}>
                <AlbumCount collected={counted ? step.collected : step.before} total={step.total} />
              </Animated.View>
            ) : (
              <Text style={{ color: colors.secondaryLabel, fontSize: type.subhead.fontSize }}>
                {t("companyCollected")}
              </Text>
            )}
          </Animated.View>
        </View>
      </Animated.View>
    </TapSurface>
  );
}
