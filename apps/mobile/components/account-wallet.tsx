import Stack from "expo-router/stack";
import { useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  type RevealController,
  RevealOverlay,
  useReveal,
  useToolbarRevealButton,
} from "@/components/reveal-overlay";
import { RolePill } from "@/components/role-pill";
import WalletScreen from "@/components/wallet-screen";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { iconForRole } from "@/lib/role-filters";
import { isPadIdiom } from "@/lib/tabs";
import { ACCOUNT_WALLET_BUTTON_LEFT, accountWalletChrome } from "@/lib/wallet-reveal";

export type AccountWalletController = RevealController;

/** `label` is the accessible name of the button that opens it, which finds a native toolbar item. */
export function useAccountWallet(label: string) {
  return useReveal(label);
}

/** The ticket button; render it inside the Account scroll content. */
export function AccountWalletButton({ wallet }: { wallet: AccountWalletController }) {
  const chrome = accountWalletChrome(useSafeAreaInsets().top, Platform.OS);
  const { t } = useLocale();
  // Beside a side column the in-page capsule cannot join the system's vertical bar; a native
  // toolbar item can. UIKit draws an item's symbol or its title, never both, so it keeps the
  // symbol and carries the word as its accessible name.
  if (useToolbarRevealButton()) {
    return (
      <Stack.Toolbar placement={isPadIdiom() ? "right" : "left"}>
        <Stack.Toolbar.Button
          icon="wallet.pass"
          accessibilityLabel={t("ticketLabel")}
          onPress={wallet.show}
        />
      </Stack.Toolbar>
    );
  }
  return (
    <View
      ref={wallet.anchor}
      collapsable={false}
      style={{
        left: ACCOUNT_WALLET_BUTTON_LEFT,
        position: "absolute",
        top: chrome.scrollButtonTop,
        zIndex: 31,
      }}
    >
      <RolePill
        testID="account-wallet-button"
        icon="wallet.pass"
        label={t("ticketLabel")}
        expanded={wallet.open}
        onPress={wallet.show}
      />
    </View>
  );
}

/** The wallet over the whole display: its page on the shared reveal. */
export function WalletReveal({
  wallet,
  initialPurpose,
  toolbar,
}: {
  wallet: AccountWalletController;
  initialPurpose?: "ticket" | "badge";
  /** The native toolbar item the wallet button is, when it is one. */
  toolbar?: { edge: "left" | "right"; trailing?: number };
}) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const [dark, setDark] = useState(false);
  return (
    <RevealOverlay
      reveal={wallet}
      testID="wallet"
      closeLabel={t("close")}
      dark={dark}
      // Only on the stage: the ordinary wallet page scrolls and pulls to refresh.
      pullToClose={dark}
      toolbar={toolbar}
      accessory={
        dark && me ? (
          <RolePill
            accessibilityLabel={`${t("walletHolderRole")}: ${me.visibleRoleName ?? t("roleUnassigned")}`}
            colorScheme="dark"
            icon={iconForRole(me.visibleRoleName ?? null)}
            label={me.visibleRoleName ?? t("roleUnassigned")}
          />
        ) : null
      }
    >
      {(contentTopInset) => (
        <WalletScreen
          onStage={setDark}
          contentTopInset={contentTopInset}
          insetAdjustment="never"
          initialPurpose={initialPurpose}
        />
      )}
    </RevealOverlay>
  );
}
