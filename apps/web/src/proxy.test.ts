// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "./proxy";

const stateOf = (returnTo?: string) => `${btoa(JSON.stringify({ userId: 1, returnTo }))}.mac`;
const open = (path: string) => proxy(new NextRequest(`https://hackos.test${path}`));

it("hands Discord's answer to the mobile app that asked for it (H43, #935)", () => {
  const query = `?code=c&state=${stateOf("app")}`;
  const answer = open(`/discord-role${query}`);
  expect(answer.status).toBe(302);
  expect(answer.headers.get("location")).toBe(`hackos://discord-callback${query}`);
});

it.each([
  `/discord-role?code=c&state=${stateOf("public-profile")}`,
  `/discord-role?code=c&state=${stateOf()}`,
  "/discord-role",
  `/login?state=${stateOf("app")}`,
])("opens the page here for %s", (path) => {
  expect(open(path).headers.get("location")).toBeNull();
});
