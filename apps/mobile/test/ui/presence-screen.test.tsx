import { screen } from "@testing-library/react-native";
import { useImperativeHandle } from "react";
import { PresenceScreen } from "@/components/presence-screen";
import { pullToRefresh } from "./pull";
import { renderMobile } from "./render";

const mockReload = jest.fn();
const mockNavigation = { getState: () => undefined, setOptions: jest.fn() };
const mockFindPerson = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "21" }),
  useNavigation: () => mockNavigation,
  useRouter: () => ({}),
  useRoute: () => ({ key: "presence" }),
  useScrollToTop: jest.fn(),
}));
jest.mock(
  "@/components/header-actions",
  () => jest.requireActual("./header-actions-mock").mockHeaderActions,
);
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/lib/scanner-db", () => ({ findPersonById: async () => mockFindPerson() }));
jest.mock("@/components/presence-management", () => ({
  PresenceManagement: ({ ref }: { ref?: React.Ref<{ reload: () => void }> }) => {
    mockUseImperativeHandle(ref, () => ({ reload: mockReload }));
    return null;
  },
}));
const mockUseImperativeHandle = useImperativeHandle;

it("reads the timeline again on a pull (H25, H55)", async () => {
  await renderMobile(<PresenceScreen />);
  await pullToRefresh();
  expect(mockReload).toHaveBeenCalledTimes(1);
});

it.each([
  ["a person on this device", { name: "Carmen", surname: "Freire", badgeId: null }],
  ["a person who is not on this device", null],
])("has a title of its own for %s (H25, H55, #1948)", async (_case, person) => {
  mockNavigation.setOptions.mockClear();
  mockFindPerson.mockReturnValue(person);
  await renderMobile(<PresenceScreen />);
  expect(mockNavigation.setOptions).toHaveBeenCalledWith(
    expect.objectContaining({ title: "personPresenceTitle" }),
  );
  if (person) expect(await screen.findByRole("header", { name: "Carmen Freire" })).toBeVisible();
});
