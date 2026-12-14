import type { ReactNode } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { type Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  LayoutAnimationConfig,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RevealQr } from "@/components/reveal-qr";
import { SegmentedControl } from "@/components/segmented-control";
import { SymbolView } from "@/components/symbol";
import { colors } from "@/theme/colors";
import { radius, type } from "@/theme/tokens";

/** The dark stage the code is shown on, lit from behind the card. */
const WALLET_STAGE = {
  backgroundColor: colors.stage,
  experimental_backgroundImage: `radial-gradient(circle at 50% 45%, ${colors.stageLight} 0%, ${colors.stageMid} 45%, ${colors.stage} 100%)`,
};

/**
 * H28: the ticket or badge as it is held up to be scanned: the code on a white card,
 * the holder's name under it, and the two passes switched above it.
 */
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
  /** The badge number, for someone who has to type it. */
  code: string | null;
  /** Shown on the card when there is no pass yet. */
  empty: string;
  tabs: string[];
  tabsLabel: string;
  selectedIndex: number;
  onSelect: (index: number) => void;
  swipe: ReturnType<typeof Gesture.Pan>;
  topInset: number;
  /** The platform's own add-to-wallet control. */
  action: ReactNode;
  notice: ReactNode;
}) {
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cardWidth = Math.min(screen.width - 64, 340);
  const qrSize = cardWidth - 72;

  return (
    <View style={[{ flex: 1, paddingTop: topInset }, WALLET_STAGE]}>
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
                entering={selectedIndex === 1 ? SlideInRight : SlideInLeft}
                exiting={selectedIndex === 0 ? SlideOutLeft : SlideOutRight}
                style={{
                  alignItems: "center",
                  backgroundColor: colors.qrBackground,
                  borderCurve: "continuous",
                  borderRadius: radius.pass,
                  gap: 20,
                  padding: 36,
                  paddingBottom: 28,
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
                    adjustsFontSizeToFit
                    numberOfLines={2}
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
                  {/* Both passes keep this line, so the card is the same height. */}
                  <Text
                    selectable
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
      {/* Held open without an action, so the card does not move between passes. */}
      <View
        style={{
          alignItems: "center",
          justifyContent: "center",
          minHeight: 48 + Math.max(insets.bottom, 16),
          paddingBottom: Math.max(insets.bottom, 16),
          paddingHorizontal: 32,
        }}
      >
        {action}
      </View>
    </View>
  );
}
