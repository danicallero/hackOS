import { describe, expect, it } from "vitest";
import {
  announcementDestinationProblem,
  announcementDestinationText,
  announcementLacksDestination,
  emptyAnnouncementForm,
} from "../src/announcement-form.js";

const names = { roles: ["Mentor"], intolerances: [] };
const t = (key: string, vars?: Record<string, string>) =>
  vars ? `${key}(${Object.values(vars).join("|")})` : key;

describe("announcement destinations (H50)", () => {
  it("notifies by default", () => {
    const values = emptyAnnouncementForm();
    expect(values.notifyUsers).toBe(true);
    expect(announcementDestinationProblem(values, "everyone")).toBeNull();
  });

  it.each([
    ["neither people nor screens", { notifyUsers: false }, "everyone", "destination"],
    ["a notification without channels", { channels: [] }, "everyone", "channel"],
    ["roles with none chosen", {}, "roles", "audience"],
    ["people with none chosen", {}, "specific", "audience"],
  ] as const)("rejects %s", (_name, patch, mode, problem) => {
    const values = { ...emptyAnnouncementForm(), channels: ["in_app" as const], ...patch };
    expect(
      announcementDestinationProblem({ ...values, channels: [...values.channels] }, mode),
    ).toBe(problem);
  });

  it("names only the chosen destinations", () => {
    const screensOnly = {
      ...emptyAnnouncementForm(),
      notifyUsers: false,
      screenPlacement: "embedded" as const,
    };
    expect(announcementDestinationText(screensOnly, "everyone", names, t)).toBe(
      "announcementDestinations(announcementDestinationScreens)",
    );
    const role = { ...emptyAnnouncementForm(), roleIds: [1] };
    expect(announcementDestinationText(role, "roles", names, t)).toBe(
      "announcementDestinations(announcementDestinationNotify(announcementAudienceRoles(Mentor)))",
    );
  });

  it("flags a stored announcement that reaches nobody", () => {
    expect(announcementLacksDestination({ notify_users: false, screen_placement: "none" })).toBe(
      true,
    );
    expect(announcementLacksDestination({ notify_users: true, screen_placement: "none" })).toBe(
      false,
    );
  });
});
