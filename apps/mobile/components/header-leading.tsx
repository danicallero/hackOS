import type { ReactNode } from "react";
import { View } from "react-native";
import { space } from "@/theme";

/** H55: Android bars set the title flush against a custom left item. */
export function HeaderLeading({ children }: { children: ReactNode }) {
  return (
    <View style={{ marginRight: process.env.EXPO_OS === "android" ? space.md : 0 }}>
      {children}
    </View>
  );
}
