import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { SheetConfirm } from "@/components/titled-glass-sheet";

export const titledGlassSheet = {
  TitledGlassSheet: ({ children, confirm }: { children: ReactNode; confirm: SheetConfirm }) => (
    <View>
      {children}
      {[confirm, confirm.secondary].map((button) =>
        button ? (
          <Pressable
            key={button.label}
            accessibilityLabel={button.label}
            onPress={button.onPress}
          />
        ) : null,
      )}
    </View>
  ),
};

/** Shows the key and its values, in Spanish. */
export const echoedLocale = {
  useLocale: () => ({
    language: "es",
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }),
};
