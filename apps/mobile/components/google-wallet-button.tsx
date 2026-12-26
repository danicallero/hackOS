import type { Language } from "@hackos/shared/locale";
import { Image } from "expo-image";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useLocale } from "@/lib/i18n";
import { radius } from "@/theme/tokens";

const SPANISH = {
  source: require("../../web/public/wallet-badges/google-wallet-button-es.svg"),
  aspectRatio: 298 / 50,
};

/** Google ships no Galician artwork, so "gl" takes the Spanish one, as on the web. */
const ARTWORK: Record<Language, { source: number; aspectRatio: number }> = {
  es: SPANISH,
  gl: SPANISH,
  en: {
    source: require("../../web/public/wallet-badges/google-wallet-button-en.svg"),
    aspectRatio: 283 / 50,
  },
};

/**
 * H28, #2003. Google's official artwork in hackOS's language: the native button of
 * `@premieroctet/react-native-wallet` follows the phone's.
 */
export function GoogleWalletButton({
  disabled,
  onPress,
}: {
  disabled: boolean;
  onPress: () => void;
}) {
  const { language, t } = useLocale();
  const { source, aspectRatio } = ARTWORK[language];
  return (
    <PressableFeedback
      accessibilityLabel={t("addToGoogleWallet")}
      accessibilityRole="button"
      disabled={disabled}
      focusRadius={radius.full}
      onPress={onPress}
      style={{ height: 48, justifyContent: "center", maxWidth: "100%", width: 48 * aspectRatio }}
    >
      <Image
        accessible={false}
        contentFit="contain"
        source={source}
        style={{ aspectRatio, width: "100%" }}
      />
    </PressableFeedback>
  );
}
