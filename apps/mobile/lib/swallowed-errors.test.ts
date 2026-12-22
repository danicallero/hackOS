import * as SecureStore from "expo-secure-store";
import { forceLocalSignOut } from "./auth-client";
import { clearAccountRemovalProgress } from "./removal-progress";

jest.mock("@better-auth/expo/client", () => ({ expoClient: () => ({}) }));
jest.mock("better-auth/react", () => ({
  createAuthClient: () => ({
    $store: { atoms: { session: { get: () => ({}), set: jest.fn() } } },
    signIn: {},
  }),
}));
jest.mock("better-auth/client/plugins", () => ({ inferAdditionalFields: () => ({}) }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const store = jest.mocked(SecureStore);
let warn: jest.SpyInstance;

beforeEach(() => {
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  store.deleteItemAsync.mockClear();
});
afterEach(() => warn.mockRestore());

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

it("H4: sign-out still deletes a session key that cannot be read", async () => {
  store.getItemAsync.mockRejectedValue(new Error("undecryptable"));

  forceLocalSignOut();
  await flush();

  const deleted = store.deleteItemAsync.mock.calls.map(([key]) => key);
  expect(deleted).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/_cookie$/),
      expect.stringMatching(/_session_data$/),
    ]),
  );
});

it("H54: a failed cleanup is reported, not thrown", async () => {
  store.deleteItemAsync.mockRejectedValueOnce(new Error("locked"));

  await expect(clearAccountRemovalProgress()).resolves.toBeUndefined();

  expect(warn).toHaveBeenCalledWith("Could not clear account removal progress", expect.any(Error));
});
