import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import { describe, expect, it, vi } from "vitest";
import {
  audienceFits,
  audienceOrNone,
  groupFlaw,
  newGroup,
  sameAudience,
} from "./campaign-audience";
import { addressesIn } from "./campaign-sends";

vi.mock("@/lib/i18n", () => ({ LANGS: ["es", "gl", "en"] }));

const audience = (changes: Partial<CampaignAudience> = {}): CampaignAudience => ({
  version: 1,
  include: [{ type: "role", roleIds: [3, 12] }],
  exclude: [],
  ...changes,
});

describe("the audience of an email (#1420)", () => {
  it("is the same one whatever the order of what was chosen", () => {
    const again = audience({ include: [{ roleIds: [12, 3], type: "role" }], languages: undefined });
    expect(sameAudience(audience(), again)).toBe(true);
    expect(sameAudience(audience(), audience({ languages: ["gl"] }))).toBe(false);
    expect(sameAudience(audience(), audience({ exclude: [{ type: "checked_in" }] }))).toBe(false);
    expect(sameAudience(audience(), null)).toBe(false);
  });

  it("is none with nothing chosen, and cannot be saved without someone to include", () => {
    expect(audienceOrNone(audience({ include: [] }))).toBeNull();
    expect(audienceFits(null)).toBe(true);
    expect(audienceFits(audience())).toBe(true);
    const onlyExcludes = audience({ include: [], exclude: [{ type: "checked_in" }] });
    expect(audienceOrNone(onlyExcludes)).toBe(onlyExcludes);
    expect(audienceFits(onlyExcludes)).toBe(false);
  });

  it("waits for every list of a group", () => {
    expect(groupFlaw(newGroup("application"))).toBe("empty");
    expect(groupFlaw({ type: "application", applicationIds: [1], statuses: [] })).toBe("empty");
    expect(
      groupFlaw({ type: "role", roleIds: Array.from({ length: 21 }, (_, id) => id + 1) }),
    ).toBe("too_many");
    const byHand = (length: number) =>
      groupFlaw({ type: "people", userIds: Array.from({ length }, (_, id) => id + 1) });
    expect([byHand(0), byHand(100), byHand(101)]).toEqual(["empty", null, "too_many"]);
    expect(groupFlaw(newGroup("sponsor_company"))).toBeNull();
    expect(audienceFits(audience({ include: [newGroup("role")] }))).toBe(false);
  });
});

it("reads the addresses of a test however they are separated, each once (#1420)", () => {
  expect(addressesIn(" a@example.com, b@example.com;\na@example.com ")).toEqual([
    "a@example.com",
    "b@example.com",
  ]);
});
