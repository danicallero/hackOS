import { fireEvent, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Platform, StyleSheet } from "react-native";
import { CompanyStack } from "@/components/company-stack";
import { coveredBy } from "@/components/overlap-stack";
import { renderMobile } from "./render";

const mockCalls: string[] = [];
jest.mock("expo-router", () => ({
  Color: { ios: {}, android: {} },
  useRouter: () => ({
    back: () => mockCalls.push("back"),
    push: (href: string) => mockCalls.push(href),
  }),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: () => "Companies" }) }));
jest.mock("@/components/company-logo", () => ({
  Logo: ({ profile, clear }: { profile: { logoUrl: string }; clear: number }) => {
    const { View } = require("react-native");
    return <View testID={`logo:${profile.logoUrl}`} style={{ margin: clear }} />;
  },
  logoCorner: () => 10,
}));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/titled-glass-sheet", () => ({
  TitledGlassSheet: ({ children }: { children: React.ReactNode }) => {
    const { View } = require("react-native");
    return <View testID="sheet">{children}</View>;
  },
}));

beforeEach(() => mockCalls.splice(0));
afterEach(() => jest.restoreAllMocks());

function Fixture({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const items = Array.from({ length: count }, (_, index) => ({
    key: String(index),
    name: `Company ${index}`,
    uri: `${index}.png`,
    href: `/companies/${index}` as const,
  }));
  return <CompanyStack items={items} open={open} onOpenChange={setOpen} />;
}

const logos = () => screen.getAllByTestId(/^logo:/, { includeHiddenElements: true });

it.each([
  [2, 2, null],
  [5, 5, null],
  [6, 4, "+2"],
  [20, 4, "+16"],
])("with %i companies shows %i logos and %s (H48)", async (count, shown, more) => {
  await renderMobile(<Fixture count={count} />);
  expect(logos()).toHaveLength(shown);
  if (more) expect(screen.getByText(more)).toBeTruthy();
  else expect(screen.queryByText(/^\+/)).toBeNull();
});

it("no logo reaches the part of its tile that the next one covers (H48)", async () => {
  await renderMobile(<Fixture count={3} />);
  const overlap = -StyleSheet.flatten(logos()[2]?.parent?.props.style).marginLeft;
  expect(overlap).toBeGreaterThan(0);
  for (const logo of logos())
    expect(StyleSheet.flatten(logo.props.style).margin).toBeGreaterThan(coveredBy(overlap));
});

it.each([
  ["ios" as const, ["back", "/companies/5"]],
  // The sheet is a window there: going back would drop the activity under it.
  ["android" as const, ["/companies/5"]],
])("on %s the sheet lists every company and leaves before the one chosen opens (H48, H55)", async (os, calls) => {
  jest.replaceProperty(Platform, "OS", os);
  await renderMobile(<Fixture count={6} />);
  expect(screen.queryByTestId("sheet")).toBeNull();
  await fireEvent.press(
    screen.getByRole("button", {
      name: "Companies: Company 0, Company 1, Company 2, Company 3, Company 4, Company 5",
    }),
  );
  await fireEvent.press(screen.getByRole("button", { name: "Company 5" }));
  expect(mockCalls).toEqual(calls);
  if (os === "android") expect(screen.queryByTestId("sheet")).toBeNull();
});
