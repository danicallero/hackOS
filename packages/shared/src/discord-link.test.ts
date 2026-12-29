import { describe, expect, it } from "vitest";
import { discordReturnOf } from "./discord-link";

const stateOf = (payload: unknown) =>
  `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;

describe("where Discord's answer goes on to (H43, #935)", () => {
  it("reads the place from the state", () => {
    expect(discordReturnOf(stateOf({ userId: 1, returnTo: "app" }))).toBe("app");
    expect(discordReturnOf(stateOf({ userId: 1, returnTo: "public-profile" }))).toBe(
      "public-profile",
    );
  });

  it.each([
    null,
    "",
    "nothing",
    "e30",
    stateOf({ userId: 1 }),
    stateOf({ returnTo: "//evil" }),
  ])("stays on the page of the roles for %s", (state) => expect(discordReturnOf(state)).toBeNull());
});
