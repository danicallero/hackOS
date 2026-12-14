import { createNativeStackNavigator } from "expo-router/native-stack";
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  NavigationIndependentTree,
  useNavigationContainerRef,
} from "expo-router/react-navigation";
import { useEffect, useState } from "react";
import { useColorScheme, View } from "react-native";
import type { PaneNativeStackProps } from "@/components/pane-native-stack";
import { colors } from "@/theme/colors";
import { PANE_BAR_INSET } from "@/theme/screen-title";

export const NATIVE_PANE_STACK = true;

// The reported column can be narrower than the strip the system leaves bare (as `SideBleed`).
export const PANE_BLEED_OVERSHOOT = 48;

const Stack = createNativeStackNavigator();

/**
 * A transparent pane lets the wash behind it show everywhere, so the navigator paints no
 * background of its own: its theme colour would otherwise cover the wash inside the stack and leave
 * it only in the strips beside it.
 */
export function paneTheme(scheme: string | null | undefined, transparent: boolean | undefined) {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return transparent ? { ...base, colors: { ...base.colors, background: "transparent" } } : base;
}

/**
 * H22-H26, H55: on iOS a pane is a real native navigation stack inside its own view (an
 * independent tree, so the app's router is untouched). Its root draws the pane's title and trailing
 * items in a native bar, and the optional pushed screen (the people finder) slides over it with its
 * own bar, back item and large title. The route's header is hidden by the host while this is
 * active, so nothing transparent covers the pane and every bar button is a real, pressable item.
 */
export function PaneNativeStack({
  bleedRight,
  children,
  enabled,
  pushed,
  rootOptions,
  transparent,
}: PaneNativeStackProps) {
  if (!enabled) return <>{children}</>;
  return (
    <NativePane
      bleedRight={bleedRight}
      pushed={pushed}
      rootOptions={rootOptions}
      transparent={transparent}
    >
      {children}
    </NativePane>
  );
}

function NativePane({
  bleedRight = 0,
  children,
  pushed,
  rootOptions,
  transparent,
}: Omit<PaneNativeStackProps, "enabled">) {
  const scheme = useColorScheme();
  const navigation = useNavigationContainerRef();
  const [ready, setReady] = useState(false);
  const open = pushed?.open ?? false;

  useEffect(() => {
    if (!ready || !navigation.isReady()) return;
    const current = (navigation.getCurrentRoute() as { name?: string } | undefined)?.name;
    if (open && current !== "pushed") navigation.navigate("pushed" as never);
    else if (!open && current === "pushed") navigation.goBack();
  }, [navigation, open, ready]);

  return (
    <View
      style={{
        flex: 1,
        marginRight: bleedRight > 0 ? -(bleedRight + PANE_BLEED_OVERSHOOT) : 0,
        paddingHorizontal: PANE_BAR_INSET,
      }}
    >
      <NavigationIndependentTree>
        <NavigationContainer
          ref={navigation}
          onReady={() => setReady(true)}
          theme={paneTheme(scheme, transparent)}
        >
          <Stack.Navigator
            screenOptions={{
              contentStyle: { backgroundColor: transparent ? "transparent" : colors.background },
              headerShadowVisible: false,
            }}
          >
            <Stack.Screen name="root" options={rootOptions}>
              {() => children}
            </Stack.Screen>
            {pushed ? (
              <Stack.Screen
                name="pushed"
                listeners={{ beforeRemove: () => pushed.onClose() }}
                options={pushed.options}
              >
                {() => pushed.render()}
              </Stack.Screen>
            ) : null}
          </Stack.Navigator>
        </NavigationContainer>
      </NavigationIndependentTree>
    </View>
  );
}
