import type { ReactNode } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useColorScheme } from "@/components/useColorScheme";
import { colors, motion, space, type } from "@/theme";

/** The page's ground fading out, so text passing under the name does not compete with it. */
const WASH = {
  light: "linear-gradient(to bottom, rgba(255,255,255,0.88) 55%, rgba(255,255,255,0) 100%)",
  dark: "linear-gradient(to bottom, rgba(0,0,0,0.9) 55%, rgba(0,0,0,0) 100%)",
};

/** For a page with pictures running under the bar: opaque through the bar, fading below it. */
const WASH_OPAQUE = {
  light: "linear-gradient(to bottom, rgba(255,255,255,0.97) 70%, rgba(255,255,255,0) 100%)",
  dark: "linear-gradient(to bottom, rgba(0,0,0,0.97) 70%, rgba(0,0,0,0) 100%)",
};

/**
 * The bar of a page that draws its own: one soft blur edge (`docs/DESIGN.md` §12) as soon as
 * content passes under it, and, once the large name has gone, the name beside the back button,
 * placed and animated as on the activity page.
 */
export function FloatingTitle({
  title,
  subtitle,
  end,
  backdrop,
  opaque = false,
}: {
  /** A taller, more opaque band, so pictures scrolling under the bar never show beside the name. */
  opaque?: boolean;
  title: string | null;
  /** A quiet second line under the name, for pages whose subject has an owner. */
  subtitle?: string | null;
  end: number;
  backdrop: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const height = insets.top + 44 + (opaque ? space.xxl + space.xl : space.xxl);
  return (
    <>
      {/* Android's band is opaque, so it waits for the name to have left the page. */}
      {process.env.EXPO_OS !== "android" ? (
        <TopEdgeBlur firm height={height} />
      ) : title ? (
        <Animated.View
          entering={FadeIn.duration(motion.duration.slow)}
          exiting={FadeOut.duration(motion.duration.base)}
          pointerEvents="none"
          style={{ height, left: 0, position: "absolute", right: 0, top: 0, zIndex: 5 }}
        >
          <TopEdgeBlur height={height} backdrop={backdrop} />
        </Animated.View>
      ) : null}
      {title ? (
        <>
          {/* Android's band is already the page's wash; iOS needs one over its blur. */}
          <View
            pointerEvents="none"
            style={{
              display: process.env.EXPO_OS === "android" ? "none" : "flex",
              experimental_backgroundImage: (opaque ? WASH_OPAQUE : WASH)[dark ? "dark" : "light"],
              height,
              left: 0,
              position: "absolute",
              right: 0,
              top: 0,
              zIndex: 5,
            }}
          />
          <Animated.View
            entering={FadeInDown.duration(motion.duration.base).withInitialValues({
              transform: [{ translateY: space.sm }],
            })}
            exiting={FadeOut.duration(motion.duration.fast)}
            pointerEvents="none"
            style={{
              height: 44,
              justifyContent: "center",
              left: 84,
              position: "absolute",
              right: end,
              top: insets.top + (opaque ? space.xxs : 0),
              zIndex: 6,
            }}
          >
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={{
                ...(subtitle ? type.subhead : type.body),
                color: colors.label,
                fontWeight: "600",
              }}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text numberOfLines={1} style={{ ...type.caption, color: colors.secondaryLabel }}>
                {subtitle}
              </Text>
            ) : null}
          </Animated.View>
        </>
      ) : null}
    </>
  );
}
