import { type ReactNode, useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  SlideInLeft,
  SlideInRight,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AuthLink } from "@/components/auth-ui";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { StepNavigationRow } from "@/components/step-navigation-row";
import type { SymbolViewProps } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { colors, motion, radius, space, type } from "@/theme";

export interface TutorialStep {
  key: string;
  symbol: SymbolViewProps["name"];
  title: string;
  body: string;
  /** The real component in the state the step teaches; it takes no touches. */
  example: ReactNode;
  /** A list row has no surface of its own, so it needs the page ground under it. */
  grounded?: boolean;
  /** The example has Liquid Glass, which never renders under a parent that fades in. */
  glass?: boolean;
  /** Extra guidance under the example. */
  after?: ReactNode;
}

/**
 * A tutorial as paged steps in the onboarding's format (H38, #934, #935). Each step shows the real
 * component instead of a drawing of it, so the two cannot drift.
 */
export function PagedTutorial({
  steps,
  visible,
  onDismiss,
}: {
  steps: readonly TutorialStep[];
  visible: boolean;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  const { bottom: bottomInset, top: topInset } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const direction = useSharedValue(1);
  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);
  const step = steps[index] ?? steps[0];
  if (!step) return null;
  const last = index === steps.length - 1;
  return (
    <Modal
      animationType={reduced ? "fade" : "slide"}
      accessibilityViewIsModal
      onRequestClose={onDismiss}
      visible={visible}
    >
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <ActivityBackdrop dark type="activity" vivid />
        <Animated.View
          key={step.key}
          pointerEvents="none"
          entering={
            reduced
              ? FadeIn.duration(motion.duration.fast)
              : () => {
                  "worklet";
                  return {
                    initialValues: {
                      transform: [{ translateX: direction.value * width }, { translateY: 0 }],
                    },
                    animations: {
                      transform: [
                        { translateX: withTiming(0, { duration: 500 }) },
                        {
                          translateY:
                            direction.value < 0
                              ? withSequence(
                                  withTiming(36, { duration: 250 }),
                                  withTiming(0, { duration: 250 }),
                                )
                              : withTiming(0, { duration: 500 }),
                        },
                      ],
                    },
                  };
                }
          }
          exiting={
            reduced
              ? FadeOut.duration(motion.duration.fast)
              : () => {
                  "worklet";
                  return {
                    initialValues: { transform: [{ translateX: 0 }, { translateY: 0 }] },
                    animations: {
                      transform: [
                        { translateX: withTiming(-direction.value * width, { duration: 500 }) },
                        {
                          translateY:
                            direction.value > 0
                              ? withSequence(
                                  withTiming(36, { duration: 250 }),
                                  withTiming(0, { duration: 250 }),
                                )
                              : withTiming(0, { duration: 500 }),
                        },
                      ],
                    },
                  };
                }
          }
          style={StyleSheet.absoluteFill}
        >
          <DriftingSymbol name={step.symbol} top={topInset + space.md} />
        </Animated.View>
        <View
          style={{
            flex: 1,
            paddingHorizontal: space.xl,
            paddingTop: Math.max(space.xxl, topInset + space.md),
          }}
        >
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.xs,
              justifyContent: "center",
            }}
          >
            {steps.length > 1
              ? steps.map((item, position) => (
                  <View
                    key={item.key}
                    style={{
                      backgroundColor:
                        position <= index ? colors.onBackdrop : colors.onBackdropSeparator,
                      borderRadius: radius.full,
                      height: 6,
                      width: position === index ? 24 : 6,
                    }}
                  />
                ))
              : null}
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              paddingVertical: space.xl,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              key={step.key}
              entering={
                step.glass
                  ? reduced
                    ? undefined
                    : (forward ? SlideInRight : SlideInLeft).duration(motion.duration.base)
                  : reduced
                    ? FadeIn.duration(motion.duration.fast)
                    : (forward ? FadeInRight : FadeInLeft)
                        .duration(motion.duration.base)
                        .withInitialValues({
                          transform: [{ translateX: forward ? space.md : -space.md }],
                        })
              }
              style={{ alignSelf: "center", gap: space.lg, maxWidth: 480, width: "100%" }}
            >
              <View style={{ alignSelf: "center", gap: space.sm, maxWidth: 480, width: "100%" }}>
                <Text
                  accessibilityRole="header"
                  style={[type.title2, { color: colors.onBackdrop }]}
                >
                  {step.title}
                </Text>
                <Text style={[type.callout, { color: colors.onBackdropSecondary }]}>
                  {step.body}
                </Text>
              </View>
              <View
                style={{
                  alignSelf: "center",
                  maxWidth: 480,
                  pointerEvents: "none",
                  width: "100%",
                  ...(step.grounded
                    ? {
                        backgroundColor: colors.background,
                        borderCurve: "continuous",
                        borderRadius: radius.container,
                        overflow: "hidden",
                        paddingHorizontal: space.lg,
                      }
                    : null),
                }}
              >
                {step.example}
              </View>
              {step.after}
            </Animated.View>
          </ScrollView>
        </View>
        <View
          style={{
            alignSelf: "center",
            maxWidth: 560,
            paddingBottom: Math.max(space.xl, bottomInset),
            gap: space.xs,
            paddingHorizontal: space.xl,
            width: "100%",
          }}
        >
          {last ? null : (
            <InkContext.Provider value={BACKDROP_INK}>
              <AuthLink role="button" label={t("queueHowItWorksSkip")} onPress={onDismiss} />
            </InkContext.Provider>
          )}
          <StepNavigationRow
            back={
              index > 0
                ? {
                    label: t("queueHowItWorksBack"),
                    onPress: () => {
                      void haptic("selection");
                      direction.value = -1;
                      setForward(false);
                      setIndex(index - 1);
                    },
                  }
                : undefined
            }
            primary={{
              label: last ? t("queueHowItWorksDone") : t("queueHowItWorksNext"),
              onPress: () => {
                if (last) {
                  void haptic("success");
                  onDismiss();
                } else {
                  void haptic("selection");
                  direction.value = 1;
                  setForward(true);
                  setIndex(index + 1);
                }
              },
            }}
          />
        </View>
      </View>
    </Modal>
  );
}
