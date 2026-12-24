import { EVENTS } from "@hackos/shared/events";
import { ButtonStyle, ButtonType, RNWalletView } from "@premieroctet/react-native-wallet";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Linking, Platform, Text, useColorScheme, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { ActionButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { WalletImmersive } from "@/components/wallet-immersive";
import { apiFetch } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { API_URL } from "@/lib/env";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { isServerEventConnected, subscribeToServerEvent } from "@/lib/server-events";
import { useCachedApi } from "@/lib/use-cached-api";
import { type WalletTicketPayload, walletCacheKey } from "@/lib/wallet-cache";
import {
  ANDROID_PKPASS_MIME_TYPES,
  PKPASS_MIME_TYPE,
  resolveAppleWalletPass,
  supportsAppleWalletButton,
  supportsAppleWalletFileHandoff,
} from "@/lib/wallet-platform";
import { colors, type } from "@/theme";

/** H28: the pass on its dark stage. `WalletReveal` is the only way in. */
export default function WalletScreen({
  contentTopInset = 0,
  initialPurpose = "ticket",
  onStage,
}: {
  contentTopInset?: number;
  /** Reports the dark stage, so the buttons over it match. */
  onStage: (dark: boolean) => void;
  /** #935 */
  initialPurpose?: "ticket" | "badge";
}) {
  useColorScheme();
  const { t } = useLocale();
  const { me } = useMeContext();
  const [selectedIndex, setSelectedIndex] = useState(initialPurpose === "badge" ? 1 : 0);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  const actionRetry = useRef<{ action: () => Promise<void>; key: string } | null>(null);

  const fetchTicket = useCallback(() => apiFetch<WalletTicketPayload>("/api/me/ticket"), []);
  const {
    data: ticket,
    loading,
    error,
    staleSince,
    load,
  } = useCachedApi(me ? walletCacheKey(me.id) : "user:unknown:wallet", fetchTicket, {
    enabled: me !== null,
    pollMs: 30_000,
    pollWhen: () => !isServerEventConnected(),
    backgroundRevalidationMs: 0,
    // The QR must open instantly and survive a down or hanging server.
    cacheFirst: true,
  });
  useEffect(() => {
    void load();
    const unsubscribeWallet = subscribeToServerEvent(
      EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
      () => void load(),
    );
    const unsubscribeResync = subscribeToServerEvent(EVENTS.REALTIME_RESYNC, () => void load());
    return () => {
      unsubscribeWallet();
      unsubscribeResync();
    };
  }, [load]);

  async function addToGoogleWallet(purpose: "ticket" | "badge") {
    const { saveUrl } = await apiFetch<{ saveUrl: string }>(`/api/me/wallet/google/${purpose}`);
    await Linking.openURL(saveUrl);
  }

  async function addToAppleWallet(purpose: "ticket" | "badge") {
    const passUrl = `${API_URL}/api/me/wallet/apple/${purpose}.pkpass`;
    const cookie = authClient.getCookie();
    const { default: WalletManager } = await import("react-native-wallet-manager");
    if (!(await WalletManager.canAddPasses())) {
      throw new Error("This device cannot add Apple Wallet passes");
    }

    try {
      // This native method downloads the authenticated pass and presents
      // PKAddPassesViewController. Unlike the local-file wrapper, it reports
      // PASS_ALREADY_EXISTS instead of silently returning without UI.
      await WalletManager.addPassFromUrl(passUrl, { Cookie: cookie });
    } catch (cause) {
      const code = (cause as { code?: string } | null)?.code;
      if (code === "PASS_ALREADY_EXISTS") {
        const latestTicket = ticket!.applePassSerialNumbers[purpose]
          ? ticket!
          : await fetchTicket();
        const pass = resolveAppleWalletPass(
          latestTicket.applePassTypeIdentifier,
          latestTicket.applePassSerialNumbers,
          purpose,
        );
        if (!pass) throw new Error("The account's Apple Wallet pass could not be identified");
        const opened = await WalletManager.viewInWallet(pass.cardIdentifier, pass.serialNumber);
        if (!opened) throw new Error("The account's Apple Wallet pass could not be opened");
        return;
      }
      if (code === "USER_CANCELLED") return;
      throw cause;
    }
  }

  /** Fallback for macOS, where PKAddPassButton is unavailable, and for other Android wallet apps. */
  async function downloadPkpass(purpose: "ticket" | "badge") {
    const passUrl = `${API_URL}/api/me/wallet/apple/${purpose}.pkpass`;
    const cookie = authClient.getCookie();
    const destination = new File(Paths.cache, `${purpose}.pkpass`);
    const file = await File.downloadFileAsync(passUrl, destination, {
      headers: { Cookie: cookie },
      idempotent: true,
    });

    if (Platform.OS === "android") {
      // H28: resolve all pass MIME aliases in one chooser, including wallets
      // that do not advertise the canonical Apple type. Older dev clients
      // without the native module retain the share/save fallback below.
      const { default: walletHandoff } = await import("@/modules/wallet-handoff");
      if (
        walletHandoff &&
        (await walletHandoff.openPkpass(
          file.contentUri,
          [...ANDROID_PKPASS_MIME_TYPES],
          t("walletDownloadPkpass"),
        ))
      )
        return;
    }

    if (!(await Sharing.isAvailableAsync())) {
      throw new Error("Sharing is not available on this device");
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: PKPASS_MIME_TYPE,
      dialogTitle: Platform.OS === "ios" ? t("addToAppleWallet") : t("walletDownloadPkpass"),
    });
  }

  function goToPurpose(nextIndex: number) {
    setSelectedIndex(nextIndex);
  }

  async function runAction(action: () => Promise<void>, key = "wallet") {
    actionRetry.current = { action, key };
    setBusyAction(key);
    setActionError(null);
    try {
      await action();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause : new Error(t("walletActionError")));
    } finally {
      setBusyAction(null);
    }
  }

  const stage = ticket !== null;
  // Before the paint, or the pass shows for a frame without the stage behind it.
  useLayoutEffect(() => {
    onStage(stage);
  }, [onStage, stage]);

  if (!ticket)
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 16 }}>
        <RequestFeedback loading={loading} error={error} onRetry={() => void load()} />
      </View>
    );

  const walletSwipeGesture = Gesture.Pan()
    .activeOffsetX([-20, 20])
    .failOffsetY([-15, 15])
    .onEnd((event) => {
      if (event.translationX < -60 && selectedIndex < 1) {
        runOnJS(haptic)("selection");
        runOnJS(goToPurpose)(selectedIndex + 1);
      } else if (event.translationX > 60 && selectedIndex > 0) {
        runOnJS(haptic)("selection");
        runOnJS(goToPurpose)(selectedIndex - 1);
      }
    });

  const purpose = selectedIndex === 0 ? "ticket" : "badge";
  const value = purpose === "ticket" ? ticket.ticketToken : ticket.badgeId;
  const label = purpose === "ticket" ? t("ticketLabel") : t("badgeLabel");
  const retryAction = actionRetry.current;
  const actionBusy = busyAction !== null;
  const showAppleWalletButton = supportsAppleWalletButton(Platform.OS, Device.deviceType);
  const showAppleWalletFileHandoff = supportsAppleWalletFileHandoff(Platform.OS, Device.deviceType);

  const holder = me ? [me.name, me.surname].filter(Boolean).join(" ") || me.email : "";
  const add = () => {
    if (actionBusy) return;
    let handoff = downloadPkpass;
    if (showAppleWalletButton) handoff = addToAppleWallet;
    if (Platform.OS === "android") handoff = addToGoogleWallet;
    void runAction(() => handoff(purpose), `wallet:${purpose}`);
  };
  let action = null;
  if (value && (showAppleWalletButton || Platform.OS === "android")) {
    const downloadFile = () => {
      if (!actionBusy) void runAction(() => downloadPkpass(purpose), `wallet:${purpose}`);
    };
    const walletButton = (
      <RNWalletView
        buttonStyle={ButtonStyle.BLACK}
        buttonType={ButtonType.PRIMARY}
        onPress={add}
        style={[
          { opacity: actionBusy ? 0.5 : 1 },
          Platform.OS === "ios" ? { height: 48, width: "100%" } : null,
        ]}
      />
    );
    action =
      Platform.OS === "android" ? (
        <View style={{ alignItems: "center", gap: 8 }}>
          {walletButton}
          <PressableFeedback
            accessibilityRole="button"
            disabled={actionBusy}
            onPress={downloadFile}
            style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16 }}
          >
            <Text style={{ ...type.subhead, color: colors.onBackdrop, fontWeight: "600" }}>
              {t("walletDownloadPkpass")}
            </Text>
          </PressableFeedback>
        </View>
      ) : (
        walletButton
      );
  } else if (value && showAppleWalletFileHandoff) {
    action = (
      <ActionButton
        label={t("addToAppleWallet")}
        icon="arrow.down.circle"
        busy={busyAction === `wallet:${purpose}`}
        onPress={add}
      />
    );
  }
  return (
    <WalletImmersive
      value={value}
      symbol={purpose === "ticket" ? "ticket.fill" : "key.card.fill"}
      qrLabel={t("walletQrCode", { label })}
      holder={holder}
      code={purpose === "badge" ? value : null}
      empty={purpose === "ticket" ? t("noTicketYet") : t("noBadgeYet")}
      tabs={[t("ticketLabel"), t("badgeLabel")]}
      tabsLabel={t("tabWallet")}
      selectedIndex={selectedIndex}
      onSelect={goToPurpose}
      swipe={walletSwipeGesture}
      topInset={contentTopInset}
      action={action}
      notice={
        <>
          <StaleDataBanner updatedAt={staleSince} />
          {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
          {actionError ? (
            <RequestFeedback
              error={actionError}
              message={t("walletActionError")}
              onRetry={
                retryAction ? () => void runAction(retryAction.action, retryAction.key) : undefined
              }
            />
          ) : null}
        </>
      }
    />
  );
}
