import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { config } from "../../src/config.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { FAKE_PROFILE, FakeSocialProvider } from "./fake-social-provider.js";

/** The local stand-in as this deployment's provider, empty and without a cached answer. */
export function useFakeSocialProvider(): FakeSocialProvider {
  const fake = new FakeSocialProvider();
  beforeAll(() => fake.start());
  afterAll(() => fake.stop());
  beforeEach(async () => {
    fake.reset();
    await invalidateSharedCache("social-channels");
    const { apiUrl, apiKey, profileId, webhookSecret } = fake.settings();
    config.ZERNIO_API_URL = apiUrl;
    config.ZERNIO_API_KEY = apiKey;
    config.ZERNIO_PROFILE_ID = profileId;
    config.ZERNIO_WEBHOOK_SECRET = webhookSecret;
    config.WEB_URL = `http://${FAKE_PROFILE.name}`;
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    return () => logged.mockRestore();
  });
  return fake;
}
