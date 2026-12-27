import { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BarColumn, usePageBarInset } from "@/components/bar-column";
import { HeaderActions } from "@/components/header-actions";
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
import { useSideInsets } from "@/lib/vertical-bar-edge";
import {
  ACCOUNT_WALLET_BUTTON_INSET,
  ACCOUNT_WALLET_BUTTON_SIZE,
  accountWalletChrome,
} from "@/lib/wallet-reveal";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { type, zIndex } from "@/theme/tokens";

/** `label` is how the native toolbar item is found: it has no view to measure. */
export function useAccountWallet(label: string) {
  return useReveal(label);
}

export function AccountWalletButton({ wallet }: { wallet: RevealController }) {
  const chrome = accountWalletChrome(useSafeAreaInsets().top);
  const barInset = usePageBarInset();
  const { t } = useLocale();
  // Beside a side column the in-page capsule cannot join the system's vertical bar; a native
  // toolbar item can. UIKit draws an item's symbol or its title, never both, so it keeps the
  // symbol and carries the word as its accessible name.
  if (useToolbarRevealButton()) {
    return (
      <>
        <BarColumn inset={barInset} />
        <HeaderActions
          right={[{ icon: "wallet.pass", label: t("ticketLabel"), onPress: wallet.show }]}
        />
      </>
    );
  }
  return (
    <View
      ref={wallet.anchor}
      collapsable={false}
      style={{
        right: ACCOUNT_WALLET_BUTTON_INSET,
        position: "absolute",
        top: chrome.buttonTop,
        zIndex: zIndex.control,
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

export function WalletReveal({
  wallet,
  initialPurpose,
  toolbar,
}: {
  wallet: RevealController;
  initialPurpose?: "ticket" | "badge";
  toolbar?: { edge: "left" | "right"; trailing?: number };
}) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const [dark, setDark] = useState(false);
  const side = useSideInsets();
  return (
    <RevealOverlay
      reveal={wallet}
      testID="wallet"
      closeLabel={t("close")}
      dark={dark}
      pullToClose={dark}
      // H28: the close circle stands where the button opened it: trailing, or in a left side column.
      trailingClose={side.left === 0}
      toolbar={toolbar}
      accessory={
        dark && me ? (
          <Text
            accessibilityLabel={`${t("walletHolderRole")}: ${me.visibleRoleName ?? t("roleUnassigned")}`}
            maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
            numberOfLines={1}
            style={{
              ...type.subhead,
              color: colors.onStage,
              fontWeight: "600",
              lineHeight: ACCOUNT_WALLET_BUTTON_SIZE,
            }}
          >
            {me.visibleRoleName ?? t("roleUnassigned")}
          </Text>
        ) : null
      }
    >
      {(contentTopInset) => (
        <WalletScreen
          onStage={setDark}
          contentTopInset={contentTopInset}
          initialPurpose={initialPurpose}
        />
      )}
    </RevealOverlay>
  );
}
