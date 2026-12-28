import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { MenuTriggerIcon } from "@/components/native-ui";
import { colors } from "@/theme";
import { renderMobile } from "./render";

const mockSymbol = jest.fn();
jest.mock("@/components/symbol", () => ({
  SymbolView: (props: object) => {
    mockSymbol(props);
    return null;
  },
}));

/** Its circle follows the ground (`GlassCircle`), so in light it was black dots on a black circle. */
describe("the symbol of a menu's button (H55)", () => {
  beforeEach(() => mockSymbol.mockClear());
  const tint = () => mockSymbol.mock.lastCall[0].tintColor;

  it("has the ink of the backdrop it is on", async () => {
    await renderMobile(
      <InkContext.Provider value={BACKDROP_INK}>
        <MenuTriggerIcon icon="ellipsis" accessibilityLabel="More" />
      </InkContext.Provider>,
    );
    expect(tint()).toEqual(colors.onBackdrop);
  });

  it("has the page's ink elsewhere, or its own", async () => {
    await renderMobile(<MenuTriggerIcon icon="ellipsis" accessibilityLabel="More" />);
    expect(tint()).toEqual(colors.label);
    await renderMobile(
      <MenuTriggerIcon icon="ellipsis" accessibilityLabel="More" tintColor={colors.accent} />,
    );
    expect(tint()).toEqual(colors.accent);
  });
});
