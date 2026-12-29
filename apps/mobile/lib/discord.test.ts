const mockMutation = jest.fn();
const mockOpen = jest.fn();
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockMutation(...args),
}));
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (...args: unknown[]) => mockOpen(...args),
}));

import { linkDiscordAccount } from "./discord";

const CONNECT = ["/api/me/discord/connect", { returnTo: "app" }];

beforeEach(() => {
  for (const mock of [mockMutation, mockOpen]) mock.mockReset();
  mockMutation.mockResolvedValueOnce({ url: "https://discord.test/start" });
});

it("finishes under the app's own session with what Discord sent back (H43, #935)", async () => {
  const url = "hackos://discord-callback?code=c1&state=s1";
  mockOpen.mockResolvedValueOnce({ type: "success", url });
  await expect(linkDiscordAccount()).resolves.toBe(true);
  expect(mockOpen).toHaveBeenCalledWith("https://discord.test/start", "hackos://discord-callback");
  expect(mockMutation.mock.calls).toEqual([
    CONNECT,
    ["/api/me/discord", { code: "c1", state: "s1" }],
  ]);
});

it.each([
  ["they closed the browser", { type: "cancel" }],
  [
    "they did not accept",
    { type: "success", url: "hackos://discord-callback?error=access_denied&state=s1" },
  ],
])("links nothing when %s", async (_reason, result) => {
  mockOpen.mockResolvedValueOnce(result);
  await expect(linkDiscordAccount()).resolves.toBe(false);
  expect(mockMutation.mock.calls).toEqual([CONNECT]);
});
