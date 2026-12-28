import type { ReactNode } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { type Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { LayoutAnimationConfig } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { RevealQr } from "@/components/reveal-qr";
import { SegmentedControl } from "@/components/segmented-control";
import { SymbolView } from "@/components/symbol";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { slideIn, slideOut } from "@/lib/slide-transition";
import { colors } from "@/theme/colors";
import { radius, space, type } from "@/theme/tokens";

/** H28: `RevealOverlay` paints the stage behind it, edge to edge. */
export function WalletImmersive({
  value,
  symbol,
  qrLabel,
  holder,
  code,
  empty,
  tabs,
  tabsLabel,
  selectedIndex,
  onSelect,
  swipe,
  topInset,
  action,
  notice,
}: {
  value: string | null;
  symbol: "ticket.fill" | "key.card.fill";
  qrLabel: string;
  holder: string;
  code: string | null;
  empty: string;
  tabs: string[];
  tabsLabel: string;
  selectedIndex: number;
  onSelect: (index: number) => void;
  swipe: ReturnType<typeof Gesture.Pan>;
  topInset: number;
  action: ReactNode;
  notice: ReactNode;
}) {
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cardWidth = Math.min(screen.width - 64, 340);
  const qrSize = cardWidth - 72;

  return (
    <View style={{ flex: 1, paddingTop: topInset }}>
      <View style={{ paddingHorizontal: 32, paddingTop: 12 }}>
        <SegmentedControl
          appearance="dark"
          label={tabsLabel}
          values={tabs}
          selectedIndex={selectedIndex}
          onChange={onSelect}
        />
      </View>
      {/* Scrolls only when large text makes the card taller than the room it has. */}
      <ScrollView
        alwaysBounceVertical={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          alignItems: "center",
          flexGrow: 1,
          gap: 16,
          justifyContent: "center",
          paddingHorizontal: 16,
          paddingVertical: 16,
        }}
      >
        {notice}
        <GestureDetector gesture={swipe}>
          <View>
            <LayoutAnimationConfig skipEntering>
              <Animated.View
                key={selectedIndex}
                // Each pass has its own side, so both slides follow from its index.
                entering={slideIn(selectedIndex === 1 ? "right" : "left")}
                exiting={slideOut(selectedIndex === 0 ? "left" : "right")}
                style={{
                  alignItems: "center",
                  backgroundColor: colors.qrBackground,
                  borderCurve: "continuous",
                  borderRadius: radius.pass,
                  gap: 20,
                  padding: space.xxxl,
                  paddingBottom: space.xxl,
                  width: cardWidth,
                }}
              >
                {value ? (
                  <View accessible accessibilityRole="image" accessibilityLabel={qrLabel}>
                    <RevealQr key={value} value={value} size={qrSize} />
                  </View>
                ) : (
                  <View style={{ gap: 12, height: qrSize, justifyContent: "center" }}>
                    <SymbolView
                      accessible={false}
                      name={symbol}
                      size={40}
                      tintColor={colors.passMutedInk}
                      style={{ alignSelf: "center" }}
                    />
                    <Text
                      style={{
                        color: colors.passMutedInk,
                        fontSize: type.body.fontSize,
                        textAlign: "center",
                      }}
                    >
                      {empty}
                    </Text>
                  </View>
                )}
                <View style={{ alignItems: "center", gap: 4 }}>
                  <Text
                    selectable
                    dynamicTypeRamp="title2"
                    style={{
                      color: colors.passInk,
                      fontSize: type.title2.fontSize,
                      fontWeight: "700",
                      textAlign: "center",
                      textTransform: "uppercase",
                    }}
                  >
                    {holder}
                  </Text>
                  <Text
                    selectable={SELECTABLE_WHEN_CUT}
                    numberOfLines={1}
                    style={{
                      color: colors.passMutedInk,
                      fontFamily: "SpaceMono",
                      fontSize: type.footnote.fontSize,
                    }}
                  >
                    {code ?? " "}
                  </Text>
                </View>
              </Animated.View>
            </LayoutAnimationConfig>
          </View>
        </GestureDetector>
      </ScrollView>
      <View
        style={{
          alignItems: "center",
          justifyContent: "center",
          minHeight: 48 + Math.max(insets.bottom, 16),
          paddingBottom: Math.max(insets.bottom, 16),
          paddingHorizontal: 32,
        }}
      >
        <InkContext.Provider value={BACKDROP_INK}>{action}</InkContext.Provider>
      </View>
    </View>
  );
}
