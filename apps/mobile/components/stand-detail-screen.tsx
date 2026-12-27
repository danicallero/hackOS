import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { ActionButton, AppSwitch, EmptyState, Section, Separator } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import {
  StandLinkResult,
  StandLogo,
  StandNfcModal,
  useStandTagLink,
} from "@/components/stand-tag-link";
import { SwipeActionRow } from "@/components/swipe-action-row";
import { SymbolView } from "@/components/symbol";
import { TitledPage } from "@/components/titled-page";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { jsonBody } from "@/lib/json-body";
import { useMeContext } from "@/lib/me-context";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { showFailure } from "@/lib/show-failure";
import type { StandSummary, StandTag } from "@/lib/stands";
import { canManageStands } from "@/lib/tabs";
import { toError } from "@/lib/to-error";
import { useNfcSupportStatus } from "@/lib/use-nfc-supported";
import { colors, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

const CODE_FONT = Platform.select({ ios: "Menlo", default: "monospace" });
const TAG_ICON = 32;

/** #935, R008: reads the staff list, so returning to it shows the same data. */
export function StandDetailScreen() {
  useColorScheme();
  const { t } = useLocale();
  const params = useLocalSearchParams<{ id: string; name?: string }>();
  const enterpriseId = Number(params.id);
  const { me } = useMeContext();
  const allowed = canManageStands(me?.capabilities ?? []);
  const nfcStatus = useNfcSupportStatus();
  const [stand, setStand] = useState<StandSummary | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [removing, setRemoving] = useState<Set<number>>(() => new Set());
  const { active, outcome, link, cancel } = useStandTagLink((_stand, tag) =>
    setStand((current) =>
      current
        ? { ...current, nfcCount: current.nfcCount + 1, tags: [...current.tags, tag] }
        : current,
    ),
  );

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      const data = await apiFetch<{ stands: StandSummary[] }>("/api/enterprises/stands");
      const found = data.stands.find((item) => item.enterpriseId === enterpriseId) ?? null;
      setStand(found);
      setMissing(found === null);
      setError(null);
    } catch (err) {
      setError(toError(err));
    }
  }, [allowed, enterpriseId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return cancel;
    }, [load, cancel]),
  );

  const title = stand?.name ?? params.name ?? "";
  async function setScannable(scannable: boolean) {
    if (!stand || scanBusy) return;
    const previous = stand.scannable;
    setScanBusy(true);
    setStand((current) => (current ? { ...current, scannable } : current));
    try {
      await apiFetch(`/api/enterprises/${stand.enterpriseId}/stand-scannable`, {
        method: "PUT",
        ...jsonBody({ scannable }),
      });
      void haptic("light");
    } catch (err) {
      setStand((current) => (current ? { ...current, scannable: previous } : current));
      void haptic("error");
      showFailure(err, apiErrorText(err, t, t("standCouldNotUpdateScannable")));
    } finally {
      setScanBusy(false);
    }
  }

  async function remove(tag: StandTag) {
    if (!stand || removing.has(tag.id)) return;
    setRemoving((current) => new Set(current).add(tag.id));
    try {
      await apiFetch(`/api/enterprises/${stand.enterpriseId}/stand-tags/${tag.id}`, {
        method: "DELETE",
      });
      void haptic("success");
      setStand((current) =>
        current
          ? {
              ...current,
              nfcCount: current.nfcCount - (tag.kind === "nfc" ? 1 : 0),
              qrCount: current.qrCount - (tag.kind === "qr" ? 1 : 0),
              tags: current.tags.filter((item) => item.id !== tag.id),
            }
          : current,
      );
    } catch (err) {
      void haptic("error");
      showFailure(err, apiErrorText(err, t, t("standTagCouldNotRemove")), () => void remove(tag));
    } finally {
      setRemoving((current) => {
        const next = new Set(current);
        next.delete(tag.id);
        return next;
      });
    }
  }

  function confirmRemove(tag: StandTag) {
    alert(
      t("standsRemoveTagConfirm"),
      // Only a QR has a consequence beyond this screen: its printed copies.
      tag.kind === "qr" ? t("standTagRemoveQrDesc") : undefined,
      [
        { text: t("cancel"), style: "cancel" },
        { text: t("remove"), style: "destructive", onPress: () => void remove(tag) },
      ],
    );
  }

  const back = "/others/stands";
  if (!allowed) {
    return (
      <TitledPage title={title} kind="name" back={back}>
        <ScreenState icon="lock.fill" art="locked" title={t("noAccessTitle")} />
      </TitledPage>
    );
  }

  const nfcTags = stand?.tags.filter((tag) => tag.kind === "nfc") ?? [];
  const qrTags = stand?.tags.filter((tag) => tag.kind === "qr") ?? [];

  return (
    <TitledPage title={title} kind="name" back={back} gap={space.xxl} onRefresh={load}>
      <StandNfcModal stand={active} onCancel={cancel} />
      {error && stand ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
      {error && !stand ? (
        <RequestFeedback error={error} onRetry={() => void load()} />
      ) : missing ? (
        <ScreenState icon="building.2" title={t("companyNotFound")} />
      ) : stand === null ? (
        <RequestFeedback loading />
      ) : (
        <>
          <Section footer={stand.scannable ? undefined : t("standsNotScannableNotice")}>
            <View
              style={{
                alignItems: "center",
                flexDirection: "row",
                gap: 12,
                minHeight: 64,
                paddingHorizontal: 16,
                paddingVertical: 12,
              }}
            >
              <StandLogo stand={stand} size={40} />
              <Text style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize }}>
                {t("standsScannable")}
              </Text>
              <AppSwitch
                accessibilityLabel={t("standsScannableFor", { name: stand.name })}
                disabled={scanBusy}
                onValueChange={(value) => void setScannable(value)}
                value={stand.scannable}
              />
            </View>
          </Section>

          <View style={{ gap: 12 }}>
            <ActionButton
              variant="filled"
              icon="wave.3.right"
              label={t("standsLinkNfc")}
              busy={active !== null}
              disabled={nfcStatus !== "supported"}
              onPress={() => void link(stand)}
            />
            {nfcStatus === "unsupported" ? (
              <Text
                selectable
                style={{
                  color: colors.secondaryLabel,
                  fontSize: type.subhead.fontSize,
                  lineHeight: 20,
                }}
              >
                {t("standsNfcUnavailable")}
              </Text>
            ) : null}
            {outcome ? <StandLinkResult outcome={outcome} /> : null}
          </View>

          {stand.tags.length === 0 ? <EmptyState icon="tag" title={t("standsNoTags")} /> : null}
          {nfcTags.length > 0 ? (
            <TagSection
              title={t("standsNfcTags")}
              tags={nfcTags}
              removing={removing}
              onRemove={confirmRemove}
            />
          ) : null}
          {qrTags.length > 0 ? (
            <TagSection
              title={t("standsQrCodes")}
              tags={qrTags}
              removing={removing}
              onRemove={confirmRemove}
            />
          ) : null}
        </>
      )}
    </TitledPage>
  );
}

function TagSection({
  title,
  tags,
  removing,
  onRemove,
}: {
  title: string;
  tags: StandTag[];
  removing: Set<number>;
  onRemove: (tag: StandTag) => void;
}) {
  return (
    <Section title={title}>
      {tags.map((tag, index) => (
        <View key={tag.id}>
          {index > 0 ? <Separator inset={16 + TAG_ICON + 12} /> : null}
          <TagRow tag={tag} busy={removing.has(tag.id)} onRemove={() => onRemove(tag)} />
        </View>
      ))}
    </Section>
  );
}

function TagRow({ tag, busy, onRemove }: { tag: StandTag; busy: boolean; onRemove: () => void }) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  return (
    <SwipeActionRow
      enabled={!busy}
      accessibilityLabel={tag.label ? `${tag.label}, ${tag.code}` : tag.code}
      trailing={{
        icon: "trash.fill",
        label: t("standsRemoveTagFor", { code: tag.label ?? tag.code }),
        name: "remove",
        caption: t("remove"),
        color: colors.destructive,
        onPress: onRemove,
      }}
      contentStyle={{
        alignItems: "center",
        backgroundColor: colors.surface,
        flexDirection: "row",
        gap: 12,
        minHeight: 56,
        opacity: busy ? 0.45 : 1,
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
    >
      <View
        style={{
          alignItems: "center",
          backgroundColor: colors.elevatedSurface,
          borderRadius: TAG_ICON / 2,
          height: TAG_ICON,
          justifyContent: "center",
          width: TAG_ICON,
        }}
      >
        <SymbolView
          accessible={false}
          name={tag.kind === "nfc" ? "wave.3.right" : "qrcode"}
          size={15}
          weight="semibold"
          tintColor={colors.secondaryLabel}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {tag.label ? (
          <Text
            numberOfLines={accessibilityText ? undefined : 1}
            style={{ color: colors.label, fontSize: type.callout.fontSize }}
          >
            {tag.label}
          </Text>
        ) : null}
        <Text
          numberOfLines={accessibilityText ? undefined : 1}
          selectable={accessibilityText || SELECTABLE_WHEN_CUT}
          style={{
            color: tag.label ? colors.secondaryLabel : colors.label,
            fontFamily: CODE_FONT,
            fontSize: tag.label ? type.footnote.fontSize : type.subhead.fontSize,
          }}
        >
          {tag.code}
        </Text>
      </View>
    </SwipeActionRow>
  );
}

export default StandDetailScreen;
