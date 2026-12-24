import { act, renderHook } from "@testing-library/react-native";

const mockRead = jest.fn();
jest.mock("./onboarding-journey", () => ({
  readOnboarding: () => mockRead(),
  readLocalOnboarding: async () => ({ answered: [], profile: null }),
}));

import { useOnboardingJourney } from "./use-onboarding-journey";

// H4, H59: one onboarding asks for everything, also for what is offered while the app stays open.

const journey = (status: string) => ({
  eventKey: "e",
  revision: 1,
  steps: [{ step: "rsvp", status }],
});
const open = (foreground = true, enabled = true) =>
  renderHook(useOnboardingJourney, { initialProps: { userId: 7, enabled, foreground } });

beforeEach(() => mockRead.mockReset());

it("reads the journey again when the app comes back, so a later offer is asked about", async () => {
  mockRead.mockResolvedValueOnce(journey("completed")).mockResolvedValueOnce(journey("pending"));
  const { result, rerender } = await open();
  expect(result.current.journey).toEqual(journey("completed"));

  await rerender({ userId: 7, enabled: true, foreground: true });
  await rerender({ userId: 7, enabled: true, foreground: false });
  expect(mockRead).toHaveBeenCalledTimes(1);

  await rerender({ userId: 7, enabled: true, foreground: true });
  expect(result.current.journey).toEqual(journey("pending"));
});

it("tries a failed read again on the next return", async () => {
  mockRead.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(journey("pending"));
  const { result, rerender } = await open();
  expect(result.current.journey).toBe("failed");
  await rerender({ userId: 7, enabled: true, foreground: false });
  await rerender({ userId: 7, enabled: true, foreground: true });
  expect(result.current.journey).toEqual(journey("pending"));
});

it("keeps what it knew when a later read fails", async () => {
  mockRead.mockResolvedValueOnce(journey("completed")).mockRejectedValueOnce(new Error("network"));
  const { result, rerender } = await open();
  await rerender({ userId: 7, enabled: true, foreground: false });
  await rerender({ userId: 7, enabled: true, foreground: true });
  expect(result.current.journey).toEqual(journey("completed"));
});

it("waits for someone who may enter", async () => {
  mockRead.mockResolvedValue(journey("pending"));
  const { result, rerender } = await open(true, false);
  expect(mockRead).not.toHaveBeenCalled();
  await act(async () => rerender({ userId: 7, enabled: true, foreground: true }));
  expect(result.current.journey).toEqual(journey("pending"));
});
