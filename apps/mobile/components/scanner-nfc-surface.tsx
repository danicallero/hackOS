import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { useIsFocused } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  type ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { BarColumn, usePageBarInset } from "@/components/bar-column";
import { FixedLayout } from "@/components/fixed-layout";
import { PageBarTitle, PageTitle, usePageTitle, usePageTop } from "@/components/page-title";
import { PressableFeedback } from "@/components/pressable-feedback";
import {
  ScannerActionButton,
  ScannerActionRow,
  type ScannerActionRowProps,
} from "@/components/scanner-action-button";
import { ScannerCodeEntry } from "@/components/scanner-code-entry";
import { ScannerErrorCard } from "@/components/scanner-error-card";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { useBarInSideColumn } from "@/lib/side-region";
import { colors } from "@/theme/colors";
import type { ReadingColumn } from "@/theme/layout-participant";
import {
  type OperatorLayout,
  READER_SYMBOL_SIZE,
  readerFit,
  surfaceFit,
  useOperatorLayout,
} from "@/theme/layout-screens";
import { space, type } from "@/theme/tokens";
import { TABLET_TAB_BAR_MIN_WIDTH } from "@/theme/window-size";

const TITLE_GAP = space.lg;

// H22–H26: both operational readers share capture geometry and input alternatives.
export function NfcScannerSurface({
  onValue,
  title,
  titleKind,
  titleTestID,
  column,
  back = false,
  barEnd = 0,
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
  /** H55: the page's title, its first line. */
  title: string;
  titleKind?: "page" | "name";
  titleTestID?: string;
  /** What the title and the content stand in. */
  column: ReadingColumn;
  /** The bar has a back circle at its leading edge. */
  back?: boolean;
  /** What the bar's own buttons take from the small title. */
  barEnd?: number;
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
  const page = usePageTitle({ root: !back });
  const barInset = usePageBarInset(back);
  // Beside a side column iOS stands the bar's own items in the column.
  const barInColumn = useBarInSideColumn();
  const top = usePageTop();
  // A name can take more than one line.
  const [titleHeight, setTitleHeight] = useState<number | null>(null);
  const titleRoom = page.inBar
    ? 0
    : (titleHeight ?? type.largeTitle.lineHeight * Math.max(1, fontScale) + TITLE_GAP);
  const { content } = column;
  // The surface fits the height it was given (a short pane included) by going dense, and the reader
  // area, which takes what the header and actions leave, shrinks last. Accessibility text scrolls.
  const fit = surfaceFit(
    baseLayout,
    surfaceHeight === null ? null : surfaceHeight - top - titleRoom - bottomInset,
    fontScale,
  );
  const layout = { ...baseLayout, stats: fit.stats, actions: fit.actions };
  const reader = fit.scrolls
    ? { symbolSize: READER_SYMBOL_SIZE.regular, showCaption: true }
    : readerFit(readerHeight, fontScale);
  const nfcLabel = nfcActive ? t("scannerNfcStop") : (nfcStartLabel ?? t("scannerNfcScan"));
  useEffect(() => {
    if (!focused || !scanningEnabled) setManualEntryVisible(false);
  }, [focused, scanningEnabled]);
  const startCapture = (start?: () => void) => () => {
    onDismissError?.();
    start?.();
  };
  const actionRow = layout.actions !== "column";
  const actionSize = layout.actions === "compact" ? "compact" : "large";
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
      <ScrollEdge enabled={fit.scrolls && hasNativeScrollEdge()}>
        <FixedLayout
          onLayout={setHeight(setSurfaceHeight)}
          onScroll={(event) => page.onOffset(event.nativeEvent.contentOffset.y)}
          scrollRef={scroll}
          testID="scanner-surface"
          contentStyle={{
            paddingBottom: bottomInset + 4,
            paddingTop: top,
          }}
        >
          <View
            onLayout={({ nativeEvent }) =>
              setColumnWidth(nativeEvent.layout.width - content.paddingHorizontal * 2)
            }
            style={{
              ...content,
              ...(fit.scrolls ? { flexGrow: 1 } : { flex: 1, minHeight: 0 }),
            }}
          >
            {page.inBar ? null : (
              <View
                onLayout={setHeight(setTitleHeight)}
                style={{ paddingBottom: TITLE_GAP }}
                testID={titleTestID}
              >
                <PageTitle page={page} title={title} kind={titleKind} />
              </View>
            )}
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
                alignItems: "center",
                gap: 16,
                justifyContent: "center",
                ...(compactUnavailable || fit.scrolls
                  ? { flexGrow: compactUnavailable ? undefined : 1, paddingVertical: 16 }
                  : { flex: 1, minHeight: 0, overflow: "hidden" }),
              }}
            >
              {!compactUnavailable && reader.symbolSize > 0 ? (
                <PressableFeedback
                  accessible={Boolean(onNfc)}
                  accessibilityRole={onNfc ? "button" : undefined}
                  accessibilityLabel={onNfc ? nfcLabel : undefined}
                  accessibilityState={{ disabled: !onNfc || !scanningEnabled, selected: nfcActive }}
                  testID="scanner-nfc-toggle"
                  disabled={!onNfc || !scanningEnabled}
                  onPress={startCapture(onNfc)}
                  style={{ padding: 12 }}
                >
                  <SymbolView
                    accessible={false}
                    name="wave.3.right"
                    tintColor={nfcActive ? colors.accent : colors.secondaryLabel}
                    size={reader.symbolSize}
                    weight="regular"
                  />
                </PressableFeedback>
              ) : null}
              {compactUnavailable || reader.showCaption ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{
                    color: colors.secondaryLabel,
                    fontSize: type.subhead.fontSize,
                    textAlign: "center",
                    maxWidth: fit.scrolls ? undefined : 280,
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
            <View style={{ gap: 12 }}>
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
      <PageBarTitle
        page={page}
        title={title}
        backdrop={null}
        column={column}
        back={back}
        end={barInColumn ? 0 : barEnd + (barInset ? column.lead - content.paddingHorizontal : 0)}
        padded
      />
      {back ? <BarColumn inset={barInset} /> : null}
      <ScannerCodeEntry
        visible={manualEntryVisible}
        onClose={() => setManualEntryVisible(false)}
        onValue={onValue}
      />
    </>
  );
}
