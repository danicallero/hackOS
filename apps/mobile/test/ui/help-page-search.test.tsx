import { fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, Text } from "react-native";

const mockSetOptions = jest.fn();
let mockGlass = false;
jest.mock("expo-router", () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useNavigation: () => ({ getState: () => undefined, setOptions: mockSetOptions }),
  useRoute: () => ({ key: "help" }),
  useRouter: () => ({}),
  useScrollToTop: () => {},
}));
jest.mock(
  "@/components/header-actions",
  () => jest.requireActual("./header-actions-mock").mockHeaderActions,
);
jest.mock("expo-router/stack", () => ({ __esModule: true, default: { Screen: () => null } }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, apiFetch: jest.fn() }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: require("react-native").View,
  isRealLiquidGlassAvailable: () => mockGlass,
}));

import { HelpPage, HelpRequestPage } from "@/components/help-desk/primitives";
import { paintedSpan } from "./painted-span";
import { renderMobile } from "./render";

const search = { placeholder: "Find a helper", onChange: jest.fn() };

beforeEach(() => {
  mockSetOptions.mockClear();
  search.onChange.mockClear();
  mockGlass = false;
});

describe("help desk search (H61, H63)", () => {
  it("is the bar's own on glass, with no field on the page", async () => {
    mockGlass = true;
    await renderMobile(
      <HelpPage title="Helpers" search={search}>
        <Text>body</Text>
      </HelpPage>,
    );
    expect(mockSetOptions.mock.calls.at(-1)?.[0]).toMatchObject({
      headerLargeTitle: false,
      headerSearchBarOptions: { placeholder: "Find a helper", placement: "integratedButton" },
      headerTransparent: true,
      title: "Helpers",
    });
    expect(screen.queryByPlaceholderText("Find a helper")).toBeNull();
  });

  it("opens out of the page's button elsewhere", async () => {
    await renderMobile(
      <HelpPage title="Helpers" search={search}>
        <Text>body</Text>
      </HelpPage>,
    );
    expect(mockSetOptions.mock.calls.at(-1)?.[0]).toEqual({ headerShown: false });
    await fireEvent.press(screen.getByRole("button", { name: "scheduleSearch" }));
    await fireEvent.changeText(screen.getByPlaceholderText("Find a helper"), "ada");
    expect(search.onChange).toHaveBeenCalledWith("ada");
  });

  it("is absent from a screen without one", async () => {
    await renderMobile(
      <HelpPage title="Helpers">
        <Text>body</Text>
      </HelpPage>,
    );
    expect(screen.queryByRole("button", { name: "scheduleSearch" })).toBeNull();
  });
});

it.each([
  "live",
  "resolved",
  "cancelled",
] as const)("runs the %s request's hero under the Duo's side column (H55, #1894)", async (tone) => {
  const page = { left: 0, right: 84 };
  await renderMobile(
    <HelpRequestPage title="helpRequestTitle" tone={tone} refresh={jest.fn()}>
      <Text testID="request">request</Text>
    </HelpRequestPage>,
    { insets: page },
  );
  const { width } = Dimensions.get("window");
  expect(paintedSpan("help-hero", width, page)).toEqual({ left: 0, right: width });
  expect(paintedSpan("request", width, page).right).toBeLessThanOrEqual(width - page.right);
});
