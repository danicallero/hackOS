import { useImperativeHandle } from "react";
import { PresenceScreen } from "@/components/presence-screen";
import { pullToRefresh } from "./pull";
import { renderMobile } from "./render";

const mockReload = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "21" }),
  useNavigation: () => ({ setOptions: jest.fn() }),
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/lib/scanner-db", () => ({ findPersonById: async () => null }));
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
