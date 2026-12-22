import { TAB_DEFINITIONS } from "@/components/opaque-router-tabs";
import { androidSymbolName } from "@/components/symbol";
import { OVERFLOW_TAB_ICON } from "@/lib/overflow-tabs";

// The tab bar reaches the auth client, whose ESM build Jest does not load here.
jest.mock("@/lib/auth-client", () => ({}));

describe("Android symbol aliases (H55)", () => {
  it.each([
    ["plus", "add"],
    ["plus.circle", "add_circle_outline"],
    ["arrow.down", "arrow_downward"],
    ["trash.fill", "delete"],
  ])("maps %s to a Material Symbol", (sfSymbol, materialSymbol) => {
    expect(androidSymbolName(sfSymbol)).toBe(materialSymbol);
  });

  it.each<[string, Record<string, string>]>([
    [
      "keeps schedule and scanner aliases covered",
      {
        calendar: "calendar_month",
        lanyardcard: "badge",
        "building.2": "business",
        "clock.badge.exclamationmark.fill": "alarm",
      },
    ],
    [
      "covers the opaque tab bar icons",
      {
        ellipsis: "more_horiz",
        "person.crop.circle": "account_circle",
        "rectangle.3.group": "dashboard",
        "wallet.pass": "account_balance_wallet",
        "person.2.crop.square.stack": "contacts",
      },
    ],
    [
      "covers the diary favorite toggle",
      {
        star: "star_border",
        "star.fill": "star",
      },
    ],
    [
      "maps bell.badge and bell.badge.fill to notifications icons",
      {
        "bell.badge": "notifications_none",
        "bell.badge.fill": "notifications",
      },
    ],
  ])("%s", (_name, aliases) => {
    for (const [sfSymbol, materialSymbol] of Object.entries(aliases)) {
      expect(androidSymbolName(sfSymbol)).toBe(materialSymbol);
    }
  });

  it("maps every tab and overflow icon, so no tab renders blank on Android", () => {
    const icons = [
      ...Object.values(TAB_DEFINITIONS).flatMap((tab) => [tab.icon, tab.selectedIcon]),
      ...Object.values(OVERFLOW_TAB_ICON),
    ].flatMap((icon) => (icon ? [String(icon)] : []));
    expect(icons.filter((icon) => !androidSymbolName(icon))).toEqual([]);
  });

  it("leaves unknown symbols available for the native fallback prop", () => {
    expect(androidSymbolName("future.symbol")).toBeUndefined();
  });
});
