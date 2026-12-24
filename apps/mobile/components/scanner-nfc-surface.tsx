import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { useIsFocused } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  type ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { FixedLayout } from "@/components/fixed-layout";
import {
  ScannerActionButton,
  ScannerActionRow,
  type ScannerActionRowProps,
} from "@/components/scanner-action-button";
import { ScannerCodeEntry } from "@/components/scanner-code-entry";
import { ScannerErrorCard } from "@/components/scanner-error-card";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { colors } from "@/theme/colors";
import {
  ACTION_ROW_MIN_WIDTH,
  type OperatorLayout,
  READER_SYMBOL_SIZE,
  readerFit,
  surfaceFit,
  useOperatorLayout,
} from "@/theme/layout-screens";
import { space, type } from "@/theme/tokens";
import { TABLET_TAB_BAR_MIN_WIDTH } from "@/theme/window-size";

// H22–H26: both operational readers share capture geometry and input alternatives.
export function NfcScannerSurface({
  onValue,
  alignLeading = false,
  topInset = 0,
  onNfc,
  onCamera,
  onOpenPeople,
  onManual,
  scanningEnabled,
  nfcActive = false,
  nfcStartLabel,
  header,
  error,
  onDismissError,
}: {
  onValue: (value: string) => void;
  alignLeading?: boolean;
  /** Height of the bar over the surface; its content starts below and scrolls under it. */
  topInset?: number;
  onNfc?: () => void;
  onCamera: () => void;
  onOpenPeople?: () => void;
  onManual?: () => void;
  scanningEnabled: boolean;
  nfcActive?: boolean;
  nfcStartLabel?: string;
  /** Stats and notices above the reader. */
  header?: (layout: OperatorLayout) => ReactNode;
  /** Why the last scan failed. A new capture clears it, so a repeated failure shows again. */
  error?: string | null;
  onDismissError?: () => void;
}) {
  const { t } = useLocale();
  const bottomInset = useRouterTabBarBottomInset();
  const focused = useIsFocused();
  const { width, fontScale } = useWindowDimensions();
  const compactUnavailable = !onNfc && width >= TABLET_TAB_BAR_MIN_WIDTH;
  const [manualEntryVisible, setManualEntryVisible] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const [columnWidth, setColumnWidth] = useState<number | null>(null);
  const [surfaceHeight, setSurfaceHeight] = useState<number | null>(null);
  const [readerHeight, setReaderHeight] = useState<number | null>(null);
  const baseLayout = useOperatorLayout(columnWidth);
  // The surface fits the height it was given (a short pane included) by going dense, and the reader
  // area, which takes what the header and actions leave, shrinks last. Accessibility text scrolls.
  const fit = surfaceFit(
    baseLayout,
    surfaceHeight === null ? null : surfaceHeight - topInset,
    fontScale,
  );
  const layout = { ...baseLayout, stats: fit.stats, actions: fit.actions };
  const reader = fit.scrolls
    ? { symbolSize: READER_SYMBOL_SIZE.regular, showCaption: true }
    : readerFit(readerHeight, fontScale);
  // A pane's bar is opaque and above the surface, so the page color fades the content out below it.
  const opaqueBar = topInset === 0;
  const nativeEdge = fit.scrolls && !opaqueBar && hasNativeScrollEdge();
  const nfcLabel = nfcActive ? t("scannerNfcStop") : (nfcStartLabel ?? t("scannerNfcScan"));
  useEffect(() => {
    if (!focused || !scanningEnabled) setManualEntryVisible(false);
  }, [focused, scanningEnabled]);
  const startCapture = (start?: () => void) => () => {
    onDismissError?.();
    start?.();
  };
  const actionRow = layout.actions !== "column";
  const desktopActions = alignLeading && compactUnavailable && layout.actions === "row";
  const actionSize =
    layout.actions === "compact" ? "compact" : desktopActions ? "regular" : "large";
  const actions: ScannerActionRowProps["actions"] = [
    ...(onOpenPeople
      ? [
          {
            label: t("scannerViewPeople"),
            icon: "person.crop.badge.magnifyingglass" as const,
            onPress: onOpenPeople,
          },
        ]
      : []),
    {
      label: t("scannerCamera"),
      icon: "camera",
      primary: !onNfc,
      disabled: !scanningEnabled,
      onPress: startCapture(onCamera),
    },
    {
      testID: UI_TEST_IDS.scanner.manualEntry,
      label: t(actionSize === "compact" ? "scannerEnterCode" : "scannerEnterManually"),
      icon: "keyboard",
      disabled: !scanningEnabled,
      onPress: startCapture(() => {
        onManual?.();
        setManualEntryVisible(true);
      }),
    },
  ];
  const setHeight =
    (set: (update: (current: number | null) => number | null) => void) =>
    ({ nativeEvent }: LayoutChangeEvent) =>
      set((current) =>
        current === nativeEvent.layout.height ? current : nativeEvent.layout.height,
      );
  return (
    <>
      <ScrollEdge enabled={nativeEdge}>
        <FixedLayout
          onLayout={setHeight(setSurfaceHeight)}
          scrollRef={scroll}
          testID="scanner-surface"
          contentStyle={{
            alignItems: alignLeading ? "flex-start" : "center",
            paddingBottom: bottomInset + 4,
            paddingHorizontal: layout.gutter,
            paddingTop: topInset,
          }}
        >
          <View
            onLayout={({ nativeEvent }) =>
              setColumnWidth((current) =>
                current === nativeEvent.layout.width ? current : nativeEvent.layout.width,
              )
            }
            style={{
              ...(fit.scrolls ? { flexGrow: 1 } : { flex: 1, minHeight: 0 }),
              maxWidth: layout.columnMaxWidth,
              width: "100%",
            }}
          >
            {header?.(layout)}
            {error ? (
              <View
                onLayout={({ nativeEvent }) =>
                  scroll.current?.scrollTo({ y: nativeEvent.layout.y, animated: true })
                }
                testID="scanner-error"
              >
                <ScannerErrorCard message={error} onDismiss={() => onDismissError?.()} />
              </View>
            ) : null}
            <View
              onLayout={setHeight(setReaderHeight)}
              style={{
                alignItems: alignLeading && compactUnavailable ? "flex-start" : "center",
                gap: 16,
                justifyContent: "center",
                ...(compactUnavailable || fit.scrolls
                  ? { flexGrow: compactUnavailable ? undefined : 1, paddingVertical: 16 }
                  : { flex: 1, minHeight: 0, overflow: "hidden" }),
              }}
            >
              {!compactUnavailable && reader.symbolSize > 0 ? (
                <Pressable
                  accessible={Boolean(onNfc)}
                  accessibilityRole={onNfc ? "button" : undefined}
                  accessibilityLabel={onNfc ? nfcLabel : undefined}
                  accessibilityState={{ disabled: !onNfc || !scanningEnabled, selected: nfcActive }}
                  testID="scanner-nfc-toggle"
                  disabled={!onNfc || !scanningEnabled}
                  onPress={startCapture(onNfc)}
                  style={({ pressed }) => ({ padding: 12, opacity: pressed ? 0.6 : 1 })}
                >
                  <SymbolView
                    accessible={false}
                    name="wave.3.right"
                    tintColor={nfcActive ? colors.accent : colors.secondaryLabel}
                    size={reader.symbolSize}
                    weight="regular"
                  />
                </Pressable>
              ) : null}
              {compactUnavailable || reader.showCaption ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{
                    color: colors.secondaryLabel,
                    fontSize: type.subhead.fontSize,
                    textAlign: alignLeading && compactUnavailable ? "left" : "center",
                    maxWidth: fit.scrolls || (alignLeading && compactUnavailable) ? undefined : 280,
                  }}
                >
                  {!onNfc
                    ? t("scannerNfcUnavailable")
                    : nfcActive
                      ? t("scannerNfcActive")
                      : t("scannerNfcIdle")}
                </Text>
              ) : null}
            </View>
            <View style={{ gap: 12, maxWidth: desktopActions ? ACTION_ROW_MIN_WIDTH : undefined }}>
              {actionRow ? (
                <ScannerActionRow
                  actions={actions}
                  size={actionSize}
                  gap={actionSize === "compact" ? 8 : undefined}
                />
              ) : (
                actions.map((action) => (
                  <ScannerActionButton key={action.label} {...action} size={actionSize} />
                ))
              )}
            </View>
          </View>
        </FixedLayout>
      </ScrollEdge>
      {fit.scrolls && !nativeEdge ? (
        <TopEdgeBlur height={opaqueBar ? space.xxl : topInset} painted={opaqueBar} />
      ) : null}
      <ScannerCodeEntry
        visible={manualEntryVisible}
        onClose={() => setManualEntryVisible(false)}
        onValue={onValue}
      />
    </>
  );
}
