import { fireEvent, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { renderMobile } from "./render";

const mockCalls: string[] = [];
jest.mock("expo-router", () => ({
  Color: { ios: {}, android: {} },
  useRouter: () => ({
    back: () => mockCalls.push("back"),
    push: (href: string) => mockCalls.push(href),
  }),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
jest.mock("@/lib/event-time", () => ({
  formatEventTime: () => "Mon 28 Dec, 12:59",
  useEventTimeZone: () => "UTC",
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/auth-client", () => ({ getSessionCookie: jest.fn() }));
jest.mock("@/components/titled-glass-sheet", () => ({
  TitledGlassSheet: ({ children }: { children: React.ReactNode }) => {
    const { View } = require("react-native");
    return <View testID="sheet">{children}</View>;
  },
}));

import { ActivityLinkSection } from "@/components/activity-link-rows";

const items = Array.from({ length: 4 }, (_, index) => ({
  id: index + 1,
  title: `Talk ${index + 1}`,
  startsAt: `2099-01-0${index + 1}T10:00:00Z`,
  location: "Hub",
}));

beforeEach(() => mockCalls.splice(0));
afterEach(() => jest.restoreAllMocks());

it.each([
  ["ios" as const, ["back", "/schedule/4"]],
  // The sheet is a window there: going back would drop the profile under it.
  ["android" as const, ["/schedule/4"]],
])("on %s the sheet with every activity leaves before the one chosen opens (H59, H55)", async (os, calls) => {
  jest.replaceProperty(Platform, "OS", os);
  await renderMobile(<ActivityLinkSection title="Activities" items={items} />);
  expect(screen.queryByText("Talk 4")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "listSeeAll" }));
  await fireEvent.press(screen.getByRole("button", { name: /^Talk 4/ }));
  expect(mockCalls).toEqual(calls);
});
