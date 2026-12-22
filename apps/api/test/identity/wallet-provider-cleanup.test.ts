import "./env.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const providers = vi.hoisted(() => ({
  expire: vi.fn(),
  push: vi.fn(),
}));

vi.mock("../../src/modules/wallet/google-wallet.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/wallet/google-wallet.js")>()),
  expireGoogleObject: providers.expire,
}));

vi.mock("../../src/modules/wallet/apple-push.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/wallet/apple-push.js")>()),
  sendApplePush: providers.push,
}));

describe("wallet provider cleanup during account removal (H54)", () => {
  beforeEach(() => {
    providers.expire.mockReset().mockResolvedValue(undefined);
    providers.push.mockReset().mockResolvedValue(undefined);
  });

  const preparation = {
    googleWalletObjectIds: [{ objectId: "obj-1", objectType: "generic" as const }],
    appleWalletPushTokens: ["token-a", "token-b"],
  };

  it("expires every Google object and pushes every Apple token", async () => {
    const { invalidateWalletProviders } = await import(
      "../../src/modules/account-removal/artifacts.js"
    );
    await invalidateWalletProviders(preparation);
    expect(providers.expire).toHaveBeenCalledWith("obj-1", "generic");
    expect(providers.push).toHaveBeenCalledTimes(2);
  });

  it("ignores a token Apple reports as unregistered and continues", async () => {
    const { invalidateWalletProviders } = await import(
      "../../src/modules/account-removal/artifacts.js"
    );
    const { ApplePushUnregisteredError } = await import("../../src/modules/wallet/apple-push.js");
    providers.push.mockRejectedValueOnce(new ApplePushUnregisteredError());
    await invalidateWalletProviders(preparation);
    expect(providers.push).toHaveBeenCalledTimes(2);
  });

  it("turns a provider outage into a retryable service-unavailable error", async () => {
    const { invalidateWalletProviders } = await import(
      "../../src/modules/account-removal/artifacts.js"
    );
    const { ServiceUnavailableError } = await import("../../src/runtime/errors.js");
    providers.expire.mockRejectedValueOnce(new Error("google down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(invalidateWalletProviders(preparation)).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
    expect(providers.push).not.toHaveBeenCalled();
  });
});
