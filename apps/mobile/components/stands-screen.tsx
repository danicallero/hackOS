import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { usePullRefresh } from "@/components/app-refresh-control";
import { ListScreenHeader } from "@/components/list-screen-header";
import { AndroidStatusBarScrim, EmptyState, Section, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import {
  StandLinkResult,
  StandLogo,
  StandNfcModal,
  useStandTagLink,
} from "@/components/stand-tag-link";
import { SymbolView } from "@/components/symbol";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { filterStands, type StandSummary } from "@/lib/stands";
import { canManageStands } from "@/lib/tabs";
import { useNfcSupportStatus } from "@/lib/use-nfc-supported";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { colors } from "@/theme/colors";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { useParticipantLayout } from "@/theme/layout-participant";
import { type } from "@/theme/tokens";

const LOGO_SIZE = 40;

/** #935, R008: `sponsors:manage` only, like the web Company tags page. */
export function StandsScreen() {
  useColorScheme();
  const { t } = useLocale();
  const router = useRouter();
  const { me } = useMeContext();
  const allowed = canManageStands(me?.capabilities ?? []);
  const nfcStatus = useNfcSupportStatus();
  const nfcSupported = nfcStatus === "supported";
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const scrollRef = useRef<ScrollView>(null);
  const trueTop = useTrueTopScroll(scrollRef);
  const readable = useParticipantLayout("list");
  const [stands, setStands] = useState<StandSummary[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [query, setQuery] = useState("");
  const { active, outcome, link, cancel } = useStandTagLink((stand, tag) =>
    setStands((current) =>
      (current ?? []).map((item) =>
        item.enterpriseId === stand.enterpriseId
          ? { ...item, nfcCount: item.nfcCount + 1, tags: [...item.tags, tag] }
          : item,
      ),
    ),
  );

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      const data = await apiFetch<{ stands: StandSummary[] }>("/api/enterprises/stands");
      setStands(data.stands);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    }
  }, [allowed]);
  const refreshControl = usePullRefresh(load);

  // Reloads on return from a company, where tags may have been removed.
  useFocusEffect(
    useCallback(() => {
      void load();
      return cancel;
    }, [load, cancel]),
  );

  if (!allowed) {
    return (
      <>
        <ListScreenHeader
          title={t("standsTitle")}
          back="/(tabs)/others/account"
          column={readable.content}
        />
        <ScreenState icon="lock.fill" art="locked" title={t("noAccessTitle")} />
      </>
    );
  }

  const visible = stands ? filterStands(stands, query) : [];
  const openStand = (stand: StandSummary) =>
    router.push({
      pathname: "/others/stand/[id]",
      params: { id: String(stand.enterpriseId), name: stand.name },
    });

  const list = (
    <ScrollView
      ref={scrollRef}
      {...trueTop.scrollProps}
      style={{ backgroundColor: colors.background, flex: 1 }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      refreshControl={refreshControl}
      contentContainerStyle={{
        gap: 16,
        paddingTop: 16,
        ...readable.content,
        paddingBottom: Math.max(32, tabBarBottomInset + 16),
      }}
    >
      <StandNfcModal stand={active} onCancel={cancel} />
      {nfcStatus === "unsupported" ? (
        <Text
          selectable
          style={{ color: colors.secondaryLabel, fontSize: type.subhead.fontSize, lineHeight: 20 }}
        >
          {t("standsNfcUnavailable")}
        </Text>
      ) : null}

      {outcome ? (
        <StandLinkResult
          outcome={outcome}
          action={
            <PressableFeedback
              accessibilityRole="button"
              accessibilityLabel={t("standsLinkNfcFor", { name: outcome.stand.name })}
              disabled={!nfcSupported || active !== null}
              onPress={() => void link(outcome.stand)}
              style={{
                alignItems: "center",
                alignSelf: "flex-start",
                flexDirection: "row",
                gap: 6,
                marginLeft: 30,
                minHeight: 36,
              }}
            >
              <Text
                style={{
                  color: colors.interactiveText,
                  fontSize: type.subhead.fontSize,
                  fontWeight: "600",
                }}
              >
                {t("standsLinkAnother")}
              </Text>
            </PressableFeedback>
          }
        />
      ) : null}

      {error && stands ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
      {error && !stands ? (
        <RequestFeedback error={error} onRetry={() => void load()} />
      ) : stands === null ? (
        <RequestFeedback loading />
      ) : visible.length === 0 ? (
        stands.length > 0 ? (
          <NoResultsState />
        ) : (
          <EmptyState icon="building.2" art="stand" title={t("standsEmpty")} />
        )
      ) : (
        <Section>
          {visible.map((stand, index) => (
            <View key={stand.enterpriseId}>
              {index > 0 ? <Separator inset={16 + LOGO_SIZE + 12} /> : null}
              <StandRow
                stand={stand}
                busy={active?.enterpriseId === stand.enterpriseId}
                disabled={!nfcSupported || active !== null}
                onOpen={() => openStand(stand)}
                onLink={() => void link(stand)}
              />
            </View>
          ))}
        </Section>
      )}
    </ScrollView>
  );

  return (
    <>
      <ListScreenHeader
        title={t("standsTitle")}
        back="/(tabs)/others/account"
        column={readable.content}
        search={{
          label: t("scheduleSearch"),
          placeholder: t("standsSearchPlaceholder"),
          query,
          onChange: setQuery,
        }}
      />
      {list}
      <AndroidStatusBarScrim />
    </>
  );
}

function StandRow({
  stand,
  busy,
  disabled,
  onOpen,
  onLink,
}: {
  stand: StandSummary;
  busy: boolean;
  disabled: boolean;
  onOpen: () => void;
  onLink: () => void;
}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  // The name and the chevron are two targets around the NFC button; both open
  // the company, so the whole row highlights while either is held.
  const [pressed, setPressed] = useState(false);
  const press = {
    onPress: onOpen,
    onPressIn: () => setPressed(true),
    onPressOut: () => setPressed(false),
  };
  const counts = t("standsCounts", { nfc: String(stand.nfcCount), qr: String(stand.qrCount) });
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: pressed ? colors.hover : "transparent",
        flexDirection: "row",
        minHeight: 64,
      }}
    >
      <PressableFeedback
        feedback="none"
        {...press}
        accessibilityRole="button"
        accessibilityLabel={stand.name}
        accessibilityHint={stand.scannable ? counts : `${counts}, ${t("standsNotScannable")}`}
        style={{
          alignItems: "center",
          alignSelf: "stretch",
          flex: 1,
          flexDirection: "row",
          gap: 12,
          paddingLeft: 16,
          paddingRight: 8,
          paddingVertical: 12,
        }}
      >
        <StandLogo stand={stand} size={LOGO_SIZE} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            numberOfLines={accessibilityText ? undefined : 1}
            style={{ color: colors.label, fontSize: type.body.fontSize, fontWeight: "600" }}
          >
            {stand.name}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
          >
            {counts}
            {stand.scannable ? null : `, ${t("standsNotScannable")}`}
          </Text>
        </View>
      </PressableFeedback>
      <PressableFeedback
        haptic="light"
        accessibilityRole="button"
        accessibilityLabel={t("standsLinkNfcFor", { name: stand.name })}
        accessibilityState={{ disabled: disabled || busy, busy }}
        disabled={disabled || busy}
        onPress={onLink}
        style={{
          alignItems: "center",
          height: 44,
          justifyContent: "center",
          width: 44,
        }}
      >
        <View
          style={{
            alignItems: "center",
            backgroundColor: colors.accentSurface,
            borderRadius: 16,
            height: 32,
            justifyContent: "center",
            width: 32,
          }}
        >
          {busy ? (
            <AppActivityIndicator color={colors.onAccentSurface} size="small" />
          ) : (
            <SymbolView
              accessible={false}
              name="wave.3.right"
              size={15}
              weight="semibold"
              tintColor={colors.onAccentSurface}
            />
          )}
        </View>
      </PressableFeedback>
      <PressableFeedback
        feedback="none"
        {...press}
        accessible={false}
        importantForAccessibility="no"
        style={{
          alignItems: "center",
          alignSelf: "stretch",
          justifyContent: "center",
          paddingLeft: 4,
          paddingRight: 16,
        }}
      >
        <SymbolView
          accessible={false}
          name="chevron.right"
          size={13}
          weight="semibold"
          tintColor={colors.tertiaryLabel}
        />
      </PressableFeedback>
    </View>
  );
}

export default StandsScreen;
