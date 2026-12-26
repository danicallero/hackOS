import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Dimensions } from "react-native";
import { useMenuPopover } from "@/components/app-menu";
import { useReveal } from "@/components/reveal-overlay";
import FoldRegion from "@/modules/fold-region";

jest.mock("@/modules/fold-region", () => ({
  __esModule: true,
  default: { barItemFrame: jest.fn(async () => null) },
}));
const mockBarItemFrame = jest.mocked(FoldRegion?.barItemFrame as jest.Mock);
const at = (x: number) => ({ x, y: 60, width: 44, height: 44 });

const { window, screen } = {
  window: Dimensions.get("window"),
  screen: Dimensions.get("screen"),
};
const resize = (width: number, height: number) =>
  act(async () => Dimensions.set({ window: { ...window, width, height }, screen }));
afterEach(() => resize(window.width, window.height));

it("closes a reveal into where its button is now, not where it was (H38, #1893)", async () => {
  mockBarItemFrame.mockResolvedValue(at(300));
  const { result } = await renderHook(() => useReveal("Queue"));
  await act(async () => result.current.show());
  await waitFor(() => expect(result.current.origin).toEqual(at(300)));
  mockBarItemFrame.mockResolvedValue(at(244));
  await act(async () => result.current.close());
  expect(result.current.open).toBe(false);
  await waitFor(() => expect(result.current.origin).toEqual(at(244)));
});

it("forgets a reveal's measured button when the window changes size (H55, #1893)", async () => {
  mockBarItemFrame.mockResolvedValue(at(300));
  const { result } = await renderHook(() => useReveal("Queue"));
  await act(async () => result.current.show());
  await waitFor(() => expect(result.current.origin).toEqual(at(300)));
  await resize(window.height, window.width);
  expect(result.current.origin).toBeNull();
  expect(result.current.open).toBe(true);
});

it("closes an open menu when the window changes size (H55, #1893)", async () => {
  const { result } = await renderHook(() => useMenuPopover());
  await act(async () => result.current.open());
  expect(result.current.visible).toBe(true);
  await resize(window.height, window.width);
  expect(result.current.visible).toBe(false);
});
