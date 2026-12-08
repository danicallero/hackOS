import { Text, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useColorScheme } from "@/components/useColorScheme";
import { colors, motion, space, type } from "@/theme";

/** The page's ground fading out, so text passing under the name does not compete with it. */
const WASH = {
  light: "linear-gradient(to bottom, rgba(255,255,255,0.88) 55%, rgba(255,255,255,0) 100%)",
  dark: "linear-gradient(to bottom, rgba(0,0,0,0.9) 55%, rgba(0,0,0,0) 100%)",
};

/**
 * The bar of a page that draws its own: one soft blur edge (`docs/DESIGN.md` §12) as soon as
 * content passes under it, and, once the large name has gone, the name beside the back button,
 * placed and animated as on the activity page.
 */
export function FloatingTitle({ title, end }: { title: string | null; end: number }) {
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const height = insets.top + 44 + space.xxl;
  return (
    <>
      <TopEdgeBlur height={height} />
      {title ? (
        <>
          <View
            pointerEvents="none"
            style={{
              experimental_backgroundImage: dark ? WASH.dark : WASH.light,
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
              left: 72,
              position: "absolute",
              right: end,
              top: insets.top,
              zIndex: 6,
            }}
          >
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={{ ...type.body, color: colors.label, fontWeight: "600" }}
            >
              {title}
            </Text>
          </Animated.View>
        </>
      ) : null}
    </>
  );
}
