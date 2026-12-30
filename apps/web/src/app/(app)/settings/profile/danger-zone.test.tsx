import { beforeEach, describe, expect, it, vi } from "vitest";
import { readAccountRemovalProgress } from "@/lib/privacy-removal";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { DangerZone } from "./danger-zone";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const assign = vi.fn();

function allow(action: "delete" | "anonymize", required: "pin" | "password" | null = null) {
  screen.net.reply("GET /api/me/removal-eligibility", {
    action,
    reasonCode: "sample",
    accessRevoked: true,
    operationalHistoryRetained: false,
    activeEventConsequences: false,
    requiresVenueExit: false,
    integrityWarning: false,
    securityPinRequired: required === "pin",
    reauthenticationRequired: required === "password",
  });
}

const REMOVALS = ["DELETE /api/me", "POST /api/me/anonymize"];
const removals = () => screen.net.writes().filter(([route]) => REMOVALS.includes(route as string));

/** The browser keeps the data of the account until its closing is certain. */
const DRAFT = "hackos.sample-draft";
const closedHere = () =>
  screen.until(() => {
    expect(assign).toHaveBeenCalledWith("/login");
    expect(window.localStorage.getItem(DRAFT)).toBeNull();
    expect(screen.net.requests("POST /api/auth/sign-out")).toHaveLength(1);
  });

async function openConfirmation(item: "deleteMyAccount" | "accountAnonymizeAction") {
  await screen.open(<DangerZone />);
  window.localStorage.setItem(DRAFT, "private");
  await screen.click("button", text(item));
  await screen.find("alertdialog", /./);
}

beforeEach(() => {
  assign.mockClear();
  vi.stubGlobal("location", { ...window.location, assign });
  for (const route of REMOVALS) screen.net.reply(route, { status: "completed" });
});

describe("closing the own account (H54)", () => {
  it.each([
    ["delete", "deleteMyAccount", "deleteAccount", ["DELETE /api/me", undefined]],
    [
      "anonymize",
      "accountAnonymizeAction",
      "accountAnonymizeAction",
      ["POST /api/me/anonymize", { confirm: true }],
    ],
  ] as const)("sends %s, the outcome the API chose, only once confirmed", async (action, item, confirm, request) => {
    allow(action);
    await openConfirmation(item);
    expect(removals()).toEqual([]);
    await screen.click("button", text(confirm));
    await closedHere();
    expect(removals()).toEqual([request]);
    expect(readAccountRemovalProgress()).toBeNull();
  });

  it("does not delete without the password", async () => {
    allow("delete", "password");
    await openConfirmation("deleteMyAccount");
    await screen.click("button", text("deleteAccount"));
    await screen.shows(text("currentPasswordRequired"));
    expect(removals()).toEqual([]);

    screen.net.reply("DELETE /api/me", () =>
      apiFailure(403, "forbidden", { code: "removal_reauthentication_invalid" }),
    );
    await screen.type(text("accountRemovalPasswordLabel"), "sample-password");
    await screen.click("button", text("deleteAccount"));
    await screen.shows(text("currentPasswordIncorrect"));
    expect(removals()).toEqual([
      ["DELETE /api/me", { reauthenticationPassword: "sample-password" }],
    ]);
    expect(assign).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(DRAFT)).toBe("private");
  });

  it("sends the code by email and does not delete without it", async () => {
    allow("delete", "pin");
    screen.net.reply("POST /api/me/removal-pin", { status: "sent" });
    await openConfirmation("deleteMyAccount");
    await screen.click("button", text("accountRemovalSendPin"));
    await screen.shows(text("accountRemovalPinDescription"));
    expect(screen.net.requests("POST /api/me/removal-pin")).toHaveLength(1);

    await screen.type(text("accountRemovalPinLabel"), "123");
    await screen.click("button", text("deleteAccount"));
    await screen.shows(text("accountRemovalPinInvalid"));
    expect(removals()).toEqual([]);

    await screen.type(text("accountRemovalPinLabel"), "123456");
    await screen.click("button", text("deleteAccount"));
    await closedHere();
    expect(removals()).toEqual([["DELETE /api/me", { securityPin: "123456" }]]);
  });

  it.each([
    ["the connection drops", () => Promise.reject(new TypeError("offline"))],
    ["the API breaks", () => apiFailure(500, "internal")],
  ])("clears this browser when %s, because the account may be closed", async (_name, reply) => {
    allow("anonymize");
    await openConfirmation("accountAnonymizeAction");
    screen.net.reply("POST /api/me/anonymize", reply);
    await screen.click("button", text("accountAnonymizeAction"));
    await closedHere();
    expect(readAccountRemovalProgress()).toEqual({ action: "anonymize", status: "processing" });
  });
});
