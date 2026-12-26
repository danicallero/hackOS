import { screen } from "@testing-library/react-native";
import { Logo } from "@/components/company-logo";
import { PersonAvatar } from "@/components/person-avatar";
import { StandLogo } from "@/components/stand-tag-link";
import { colors } from "@/theme/colors";
import { ratio, rgb, WHITE } from "./contrast";
import { renderMobile } from "./render";

const mockSymbol = jest.fn();
jest.mock("@/components/symbol", () => ({
  SymbolView: (props: object) => {
    mockSymbol(props);
    return null;
  },
}));
jest.mock("@/components/useColorScheme", () => ({ useColorScheme: () => "dark" }));
jest.mock("@/lib/nfc-reader", () => ({}));
jest.mock("@/lib/api", () => ({ getCurrentSessionCookie: () => "", apiFetch: jest.fn() }));
jest.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
jest.mock("@/lib/image-tint", () => ({
  prefetchImageTint: jest.fn(),
  useImageBleed: () => false,
}));

/** #1948: a logo's plate is white in dark too, where the page's own greys are almost white. */
describe("what stands in for a missing logo in dark", () => {
  beforeEach(() => mockSymbol.mockClear());

  it("has contrast on the white plate", () => {
    expect(ratio(rgb(colors.onLogoPlate), WHITE)).toBeGreaterThanOrEqual(4.5);
  });

  it("is the plate's grey in the letter of a stand", async () => {
    const stand = { enterpriseId: 1, name: "Acme", logoUrl: null };
    await renderMobile(<StandLogo stand={stand as never} size={40} />);
    expect(screen.getByText("A")).toHaveStyle({ color: colors.onLogoPlate });
  });

  it("is the plate's grey in the symbol of a company", async () => {
    await renderMobile(<Logo profile={{ logoUrl: null }} dark muted={false} />);
    await renderMobile(<PersonAvatar kind="sponsor" size={40} uri={null} />);
    expect(mockSymbol).toHaveBeenCalled();
    for (const [props] of mockSymbol.mock.calls) expect(props.tintColor).toBe(colors.onLogoPlate);
  });

  it("follows the page on the dark plate of a negative logo", async () => {
    const profile = { logoUrl: null, logoNegativeUrl: "https://logo/dark.png" };
    await renderMobile(<Logo profile={profile} dark muted={false} />);
    expect(mockSymbol.mock.calls[0][0].tintColor).toBe(colors.secondaryLabel);
  });
});
