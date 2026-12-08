import { Slot, usePathname } from "expo-router";
import { View } from "react-native";
import { LayoutAnimationConfig } from "react-native-reanimated";
import { AuthBackdrop } from "@/components/auth-backdrop";

/**
 * H4: one backdrop for the whole signed-out flow. A navigator would slide a copy of it with every
 * screen, so the screens are swapped here and only their content moves.
 */
export default function AuthLayout() {
  const signIn = usePathname() === "/sign-in";
  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <AuthBackdrop markSide={signIn ? "right" : "left"} />
      <LayoutAnimationConfig skipEntering>
        <Slot />
      </LayoutAnimationConfig>
    </View>
  );
}
