import { waitFor } from "@testing-library/react-native";
import { useImperativeHandle } from "react";
import { PresenceScreen } from "@/components/presence-screen";
import { pullToRefresh } from "./pull";
import { renderMobile } from "./render";

const mockReload = jest.fn();
const mockNavigation = { setOptions: jest.fn() };
const mockFindPerson = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "21" }),
  useNavigation: () => mockNavigation,
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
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

it("names its bar after the person (H25, H55)", async () => {
  mockFindPerson.mockReturnValue({ name: "Carmen", surname: "Freire", badgeId: null });
  await renderMobile(<PresenceScreen />);
  await waitFor(() =>
    expect(mockNavigation.setOptions).toHaveBeenCalledWith({ title: "Carmen Freire" }),
  );
});
