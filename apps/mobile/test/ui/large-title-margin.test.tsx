/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { renderMobile } from "./render";

let mockGlass = true;
jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireNativeView: () => {
    const { View } = jest.requireActual("react-native");
    return (props: object) => <View testID="large-title-margin" {...props} />;
  },
  requireOptionalNativeModule: () => ({}),
}));
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({}),
}));
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("@/components/header-actions", () => ({
  DrawnHeaderActions: () => null,
  HeaderActions: () => null,
  headerTitle: () => null,
}));
jest.mock("@/components/native-ui", () => ({
  LegacyBackButton: () => null,
  LegacyScreenHeader: () => null,
}));
jest.mock("@/components/navigation", () => ({ safeBack: jest.fn() }));
jest.mock("@/components/glass-view", () => ({ isRealLiquidGlassAvailable: () => mockGlass }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/lib/bar-title", () => ({ useBarTitleOptions: () => ({}) }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import { ListScreenHeader } from "@/components/list-screen-header";
import { participantLayout } from "@/theme/layout-participant";

const COMPONENTS = join(__dirname, "../../components");
const column = participantLayout(820, 1, "list").content;

beforeEach(() => {
  mockGlass = true;
});

it("lays the title's line out as the rows of a pushed list (H55, #1974)", async () => {
  await renderMobile(<ListScreenHeader title="Gallery" back="/" column={column} />);
  const marker = screen.getByTestId("large-title-margin", { includeHiddenElements: true });
  expect(marker.children[0]).toHaveStyle(column);
});

it("mounts after the list, which stays the screen's first native child", async () => {
  await renderMobile(<ListScreenHeader title="Gallery" back="/" column={column} />);
  const marker = screen.getByTestId("large-title-margin", { includeHiddenElements: true });
  expect(StyleSheet.flatten(marker.props.style)).toMatchObject({ position: "absolute", zIndex: 1 });
  expect(marker.props.pointerEvents).toBe("none");
});

it("leaves the fixed title of a tab's root and the drawn header alone", async () => {
  await renderMobile(<ListScreenHeader title="Contacts" />);
  mockGlass = false;
  await renderMobile(<ListScreenHeader title="Gallery" back="/" column={column} />);
  expect(screen.queryByTestId("large-title-margin", { includeHiddenElements: true })).toBeNull();
});

/** Large titles that a route's layout asks for, so the screen's own file never names them. */
const TITLED_BY_THEIR_ROUTE = [
  "announcement-manage-view.tsx",
  "others-hub-screen.tsx",
  "project-invites-screen.tsx",
  "stand-detail-screen.tsx",
  "sync-queue-screen.tsx",
];

it("reaches every page with a large title", () => {
  const titled = readdirSync(COMPONENTS).filter(
    (name) =>
      name.endsWith(".tsx") &&
      /headerLargeTitle: true/.test(readFileSync(join(COMPONENTS, name), "utf8")),
  );
  expect(titled.length).toBeGreaterThan(0);
  const missing = [...titled, ...TITLED_BY_THEIR_ROUTE].filter(
    (name) => !/<LargeTitleMargin\b/.test(readFileSync(join(COMPONENTS, name), "utf8")),
  );
  expect(missing).toEqual([]);
});
