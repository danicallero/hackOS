import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDetail } from "@/lib/types";
import { router } from "@/test/navigation-mock";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { ProfileHeader } from "./profile-header";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const user = {
  id: 24,
  name: "Sample",
  surname: "Person",
  email: "sample@example.test",
  image: null,
} as unknown as UserDetail;

const eligibility = (action: "delete" | "anonymize") => ({
  action,
  reasonCode: "sample",
  accessRevoked: true,
  operationalHistoryRetained: action === "anonymize",
  activeEventConsequences: false,
  requiresVenueExit: false,
  integrityWarning: false,
  securityPinRequired: false,
  reauthenticationRequired: false,
});

const header = (
  <ProfileHeader user={user} onPhotoChanged={() => {}} facts={null} menuItems={<p>Other</p>} />
);

beforeEach(() => {
  router.push.mockClear();
  screen.net.reply("GET /api/users/24/removal-eligibility", eligibility("delete"));
});

describe("removing an account from its record (H10)", () => {
  it.each([
    ["somebody who only edits people", CAPABILITIES.USERS_WRITE, 1],
    ["an administrator on their own record", CAPABILITIES.ADMIN_ALL, 24],
  ])("is not offered to %s", async (_name, capability, id) => {
    await screen.open(header, [capability], { id });
    await screen.click("button", text("moreActions"));
    await screen.shows("Other");
    expect(screen.has("menuitem", /./)).toBe(false);
    expect(screen.net.requests("GET /api/users/24/removal-eligibility")).toHaveLength(0);
  });

  it.each([
    ["delete", "deleteAccount", "deleteAccount", "DELETE /api/users/24", "accountDeleted"],
    [
      "anonymize",
      "anonymizeAccount",
      "anonymizeAction",
      "POST /api/users/24/anonymize",
      "accountAnonymized",
    ],
  ] as const)("sends %s, the outcome the API chose, only once confirmed", async (action, item, confirm, route, done) => {
    screen.net.reply("GET /api/users/24/removal-eligibility", eligibility(action));
    screen.net.reply(route, { status: "completed" });
    await screen.open(header, [CAPABILITIES.ADMIN_ALL]);
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text(item));
    await screen.find("alertdialog", /Sample Person/);
    expect(screen.net.writes()).toEqual([]);

    await screen.click("button", text(confirm));
    await screen.shows(text(done));
    expect(screen.net.writes()).toEqual([[route, undefined]]);
    expect(router.push).toHaveBeenCalledWith("/users");
  });

  it("stays on the record and says why when the API refuses", async () => {
    screen.net.reply("DELETE /api/users/24", () => apiFailure(409, "conflict"));
    await screen.open(header, [CAPABILITIES.ADMIN_ALL]);
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text("deleteAccount"));
    await screen.click("button", text("deleteAccount"));
    await screen.shows(text("couldNotRemoveAccount"));
    expect(router.push).not.toHaveBeenCalled();
  });
});
