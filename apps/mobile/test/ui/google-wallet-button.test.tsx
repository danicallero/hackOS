import type { Language } from "@hackos/shared/locale";
import { fireEvent, screen } from "@testing-library/react-native";
import { GoogleWalletButton } from "@/components/google-wallet-button";
import { renderMobile } from "./render";

let mockLanguage: Language = "en";
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: mockLanguage, t: (key: string) => key }),
}));
jest.mock("expo-image", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    Image: ({ source }: { source: unknown }) =>
      ReactLib.createElement(View, { testID: "artwork", source }),
  };
});

const spanish = require("../../../web/public/wallet-badges/google-wallet-button-es.svg");
const english = require("../../../web/public/wallet-badges/google-wallet-button-en.svg");

describe("GoogleWalletButton (H28, #2003)", () => {
  it.each<[Language, unknown]>([
    ["es", spanish],
    ["gl", spanish],
    ["en", english],
  ])("draws the artwork of hackOS's language: %s", async (language, artwork) => {
    mockLanguage = language;
    const onPress = jest.fn();
    await renderMobile(<GoogleWalletButton disabled={false} onPress={onPress} />);

    expect(screen.getByTestId("artwork").props.source).toEqual(artwork);
    await fireEvent.press(screen.getByRole("button", { name: "addToGoogleWallet" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("tells the two artworks apart", () => {
    expect(spanish).not.toEqual(english);
  });
});
