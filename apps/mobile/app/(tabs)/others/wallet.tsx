import { useRouter } from "expo-router";
import { Stack } from "expo-router/stack";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { AdaptiveToolbarButton, AndroidStatusBarScrim } from "@/components/native-ui";
import { safeBack, transparentDetailHeaderOptions } from "@/components/navigation";
import WalletScreen from "@/components/wallet-screen";
import { useLocale } from "@/lib/i18n";
import { ACCOUNT_WALLET_BUTTON_GAP, accountWalletChrome } from "@/lib/wallet-reveal";

/** H28: a directly opened Wallet needs a close action even without stack history. */
export default function WalletRoute() {
  const router = useRouter();
  const { t } = useLocale();
  const chrome = accountWalletChrome(useSafeAreaInsets().top);
  const nativeToolbar = Platform.OS === "ios" && isRealLiquidGlassAvailable();

  return (
    <>
      <WalletScreen
        contentTopInset={nativeToolbar ? ACCOUNT_WALLET_BUTTON_GAP : chrome.walletContentTop}
        insetAdjustment={nativeToolbar ? "automatic" : "never"}
      />
      <Stack.Screen
        options={
          nativeToolbar
            ? { ...transparentDetailHeaderOptions, headerBackVisible: false }
            : { headerShown: false }
        }
      />
      <AndroidStatusBarScrim />
      <AdaptiveToolbarButton
        top={chrome.buttonTop}
        side="right"
        icon="xmark"
        accessibilityLabel={t("close")}
        onPress={() => safeBack(router, "/others/account")}
      />
    </>
  );
}
