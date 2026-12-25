import { useRouter } from "expo-router";
import { Stack } from "expo-router/stack";
import type { ReactElement } from "react";
import { Text, View } from "react-native";
import { GlassView } from "@/components/glass-view";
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
  toolbarAccessory,
}: {
  queue: PendingScan[];
  localError: Error | null;
  nativeToolbar?: boolean;
  toolbarAccessory?: ReactElement;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const health = scannerQueueHealth(queue, localError);
  const label = health.needsAttention ? t("scannerStateAttention") : t("scannerStateReady");
  const badge = queueStatusBadge(health);
  const open = () => router.push("/scan/sync-queue");

  if (nativeToolbar) {
    return (
      <Stack.Toolbar placement="right">
        {toolbarAccessory ? (
          <Stack.Toolbar.View hidesSharedBackground>{toolbarAccessory}</Stack.Toolbar.View>
        ) : null}
        {toolbarAccessory ? <Stack.Toolbar.Spacer width={8} /> : null}
        <Stack.Toolbar.Button accessibilityLabel={label} icon={QUEUE_STATUS_SYMBOL} onPress={open}>
          {badge ? (
            <Stack.Toolbar.Badge style={badge.style}>{badge.value}</Stack.Toolbar.Badge>
          ) : null}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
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
