import { act, fireEvent, screen } from "@testing-library/react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { Platform, StyleSheet } from "react-native";
import { AlertHost } from "@/components/alert-host";
import { SearchablePickerSheet } from "@/components/searchable-picker";
import { reportContent } from "@/lib/reports";
import { renderMobile } from "./render";

const { FilterMenu } = jest.requireActual<typeof import("@/components/filter-menu")>(
  "@/components/filter-menu.tsx",
);
const mockMutation = jest.fn();
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockMutation(...args),
}));
jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/use-true-top-scroll", () => ({
  useTrueTopScroll: () => ({ scrollProps: {}, scrollToTop: jest.fn() }),
}));
jest.mock("expo-router/stack", () => ({ __esModule: true, default: {} }));
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ back: jest.fn() }),
}));

beforeEach(() => {
  jest.replaceProperty(Platform, "OS", "android");
});
afterEach(() => jest.restoreAllMocks());

it("starts a picker right under its bar, which already pushes it down (H55)", async () => {
  await renderMobile(
    <HeaderHeightContext.Provider value={100}>
      <SearchablePickerSheet title="Pick" searchPlaceholder="Search" query="" onQuery={jest.fn()}>
        {null}
      </SearchablePickerSheet>
    </HeaderHeightContext.Provider>,
  );
  const list = screen.getByTestId("picker-list");
  const content = StyleSheet.flatten(list.props.contentContainerStyle);
  expect(content.paddingTop ?? content.paddingVertical).toBe(16);
});

it("offers every reason to report and a way out (H18)", async () => {
  mockMutation.mockResolvedValue({});
  await renderMobile(<AlertHost />);
  await act(async () => reportContent({ projectId: 5 }, (key) => key, null));
  expect(screen.getAllByRole("button")).toHaveLength(5);
  expect(screen.getByText("cancel")).toBeTruthy();
  await fireEvent.press(screen.getByText("reportReasonSpam"));
  expect(mockMutation).toHaveBeenCalledWith("/api/reports", {
    projectId: 5,
    reason: "spam",
  });
});

it.each([true, false])("tells TalkBack whether a filter is on: %s (H55)", async (active) => {
  await renderMobile(
    <FilterMenu
      accessibilityLabel="Filter"
      active={active}
      items={["Meals", "Talks"].map((id) => ({ id, label: id, selected: active }))}
      onSelect={jest.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "Filter" }).props.accessibilityState.selected).toBe(
    active,
  );
});
