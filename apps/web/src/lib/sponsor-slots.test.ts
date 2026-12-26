import { afterEach, expect, it, vi } from "vitest";
import { type SponsorActivityInput, sponsorSlotsApi } from "./sponsor-slots";

afterEach(() => vi.unstubAllGlobals());

it("pressing again after a lost answer repeats the same request instead of adding an activity", async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockImplementation(async () => Response.json({ id: 1 }, { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  const create = () =>
    sponsorSlotsApi.createActivity(3, { title: "Demo" } as unknown as SponsorActivityInput);
  await expect(create()).rejects.toThrow();
  await create();
  await create();
  const keys = fetchMock.mock.calls.map(([, init]) =>
    new Headers(init.headers).get("Idempotency-Key"),
  );
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});
