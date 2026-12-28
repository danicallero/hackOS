import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AuthLink } from "@/components/auth-ui";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { EmptyArt } from "@/components/empty-art";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { StepNavigationRow } from "@/components/step-navigation-row";
import type { SymbolViewProps } from "@/components/symbol";
import { DarkPageBars } from "@/components/system-bars";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { WindowModal } from "@/components/window-modal";
import { BRAND_ARTWORK, type EmptyArtKind } from "@/lib/brand-artwork";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { slideIn } from "@/lib/slide-transition";
import { colors, motion, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

export interface TutorialStep {
  key: string;
  symbol: SymbolViewProps["name"];
  art: EmptyArtKind;
  title: string;
  body: string;
  example: ReactNode;
  /** A list row has no surface of its own, so it needs the page ground under it. */
  grounded?: boolean;
  /** The example has Liquid Glass, which never renders under a parent that fades in. */
  glass?: boolean;
  after?: ReactNode;
}

const WASH = "activity";
const DOT = 6;
/** The step and the buttons under it share their edges on a wide screen. */
const COLUMN = 480;

/** H38, #934, #935: steps show the real component, so tutorial and app cannot drift. */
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
  const [dockHeight, setDockHeight] = useState(0);
  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);
  const step = steps[index] ?? steps[0];
  if (!step) return null;
  const last = index === steps.length - 1;
  const dotsTop = Math.max(space.xxl, topInset + space.md);
  return (
    <WindowModal
      animationType={reduced ? "fade" : "slide"}
      accessibilityViewIsModal
      onRequestClose={onDismiss}
      visible={visible}
    >
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <DarkPageBars />
        <ActivityBackdrop dark type={WASH} vivid />
        <Animated.View
          key={step.key}
          pointerEvents="none"
          entering={
            reduced
              ? FadeIn.duration(motion.duration.fast).reduceMotion(ReduceMotion.Never)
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
              ? FadeOut.duration(motion.duration.fast).reduceMotion(ReduceMotion.Never)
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
          {BRAND_ARTWORK ? null : <DriftingSymbol name={step.symbol} top={topInset + space.md} />}
        </Animated.View>
        <ScrollView
          // A new step starts at its top, not where the last one was scrolled to.
          key={`${step.key}-content`}
          testID="tutorial-scroll"
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingBottom: dockClearance(dockHeight),
            paddingHorizontal: space.xl,
            paddingTop: dotsTop + DOT + space.xl,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={
              step.glass
                ? reduced
                  ? undefined
                  : slideIn(forward ? "right" : "left", { duration: motion.duration.base })
                : reduced
                  ? FadeIn.duration(motion.duration.fast).reduceMotion(ReduceMotion.Never)
                  : (forward ? FadeInRight : FadeInLeft)
                      .duration(motion.duration.base)
                      .withInitialValues({
                        transform: [{ translateX: forward ? space.md : -space.md }],
                      })
            }
            style={{ alignSelf: "center", gap: space.lg, maxWidth: COLUMN, width: "100%" }}
          >
            <View style={{ alignItems: "center" }}>
              <EmptyArt kind={step.art} onWash />
            </View>
            <View style={{ alignSelf: "center", gap: space.sm, maxWidth: COLUMN, width: "100%" }}>
              <Text
                accessibilityRole="header"
                dynamicTypeRamp="title2"
                style={[type.title2, { color: colors.onBackdrop }]}
              >
                {step.title}
              </Text>
              <Text style={[type.callout, { color: colors.onBackdropSecondary }]}>{step.body}</Text>
            </View>
            <View
              style={{
                alignSelf: "center",
                maxWidth: COLUMN,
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
              {step.grounded ? (
                step.example
              ) : (
                <InkContext.Provider value={BACKDROP_INK}>{step.example}</InkContext.Provider>
              )}
            </View>
            {step.after}
          </Animated.View>
        </ScrollView>
        <TopEdgeBlur
          dark
          height={dotsTop + DOT + space.lg}
          backdrop={<ActivityBackdrop dark type={WASH} vivid />}
        />
        <View
          pointerEvents="none"
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: space.xs,
            justifyContent: "center",
            left: 0,
            position: "absolute",
            right: 0,
            top: dotsTop,
            zIndex: zIndex.bandControl,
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
                    height: DOT,
                    width: position === index ? 24 : DOT,
                  }}
                />
              ))
            : null}
        </View>
        <FloatingDock
          wash={WASH}
          height={dockHeight}
          onHeight={setDockHeight}
          style={{
            alignSelf: "center",
            maxWidth: COLUMN + space.xl * 2,
            paddingBottom: Math.max(space.xl, bottomInset),
            gap: space.xs,
            paddingHorizontal: space.xl,
            paddingTop: space.md,
            width: "100%",
          }}
        >
          {last ? null : (
            <InkContext.Provider value={BACKDROP_INK}>
              <AuthLink role="button" label={t("skip")} onPress={onDismiss} />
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
        </FloatingDock>
      </View>
    </WindowModal>
  );
}
