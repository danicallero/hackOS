import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { GlassView } from "@/components/glass-view";
import { HeaderActions, type HeaderFilter } from "@/components/header-actions";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { QUEUE_STATUS_SYMBOL, queueStatusBadge } from "@/lib/pane-header-items";
import { scannerQueueHealth } from "@/lib/scanner-state";
import type { PendingScan } from "@/lib/scanner-types";
import { radius, type } from "@/theme";
import { colors } from "@/theme/colors";
import { MIN_TARGET } from "@/theme/tokens";

/** The way into the sync queue from a scanner: its state, one tap from the queue itself (H25). */
export function ScannerQueueButton({
  queue,
  localError,
  nativeToolbar = false,
  filter,
}: {
  queue: PendingScan[];
  localError: Error | null;
  nativeToolbar?: boolean;
  /** Shares the native bar with the button. */
  filter?: HeaderFilter["filter"];
}) {
  const { t } = useLocale();
  const router = useRouter();
  const health = scannerQueueHealth(queue, localError);
  const label = health.needsAttention ? t("scannerStateAttention") : t("scannerStateReady");
  const badge = queueStatusBadge(health);
  const open = () => router.push("/scan/sync-queue");

  if (nativeToolbar) {
    return (
      <HeaderActions
        right={[
          filter && { filter },
          filter && "gap",
          { icon: QUEUE_STATUS_SYMBOL, label, badge: badge ?? undefined, onPress: open },
        ]}
      />
    );
  }
  return (
    <GlassView
      colorScheme="auto"
      glassEffectStyle="regular"
      isInteractive
      style={{
        alignSelf: "center",
        borderRadius: radius.full,
        minHeight: MIN_TARGET,
        overflow: "hidden",
      }}
    >
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={open}
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: 8,
          justifyContent: "center",
          minHeight: MIN_TARGET,
          paddingHorizontal: 14,
        }}
      >
        <View>
          <SymbolView
            accessible={false}
            name={QUEUE_STATUS_SYMBOL}
            size={16}
            tintColor={colors.label}
          />
          {badge ? (
            <View
              testID="scanner-queue-badge"
              style={{
                alignItems: "center",
                backgroundColor: badge.style.backgroundColor,
                borderRadius: radius.full,
                height: 16,
                justifyContent: "center",
                minWidth: 16,
                paddingHorizontal: 4,
                position: "absolute",
                right: -10,
                top: -8,
              }}
            >
              <Text
                style={{
                  ...type.caption,
                  color: badge.style.color,
                  fontVariant: ["tabular-nums"],
                  fontWeight: "700",
                  lineHeight: 16,
                }}
              >
                {badge.value}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={{ ...type.compact, color: colors.label, fontWeight: "700" }}>{label}</Text>
      </PressableFeedback>
    </GlassView>
  );
}
