const mockApiFetch = jest.fn();
jest.mock("./api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("./offline-cache", () => ({ writeCachedValue: jest.fn() }));

import * as announcements from "./announcements-admin";
import * as schedule from "./schedule";

beforeEach(() => mockApiFetch.mockReset().mockResolvedValue({ users: ["found"] }));

const activity = { title: "Opening" } as schedule.ScheduleCreateInput;
const announcement = { title: "Dinner" } as announcements.AnnouncementInput;
const rsvp: schedule.ScheduleRsvpSettings = {
  enabled: true,
  kinds: ["yes", "no"],
  roleIds: [1],
  nameI18n: { en: "Dinner" },
  descriptionI18n: null,
  rsvpDate: "2026-02-27",
  closesAt: null,
};

it.each<[string, () => Promise<unknown>, string, string, unknown]>([
  [
    "creates an activity",
    () => schedule.createScheduleItem(activity),
    "POST",
    "/api/schedule",
    activity,
  ],
  [
    "edits an activity",
    () => schedule.updateScheduleItem(3, activity),
    "PATCH",
    "/api/schedule/3",
    activity,
  ],
  [
    "deletes an activity",
    () => schedule.deleteScheduleItem(3),
    "DELETE",
    "/api/schedule/3",
    undefined,
  ],
  [
    "translates an activity",
    () => schedule.saveScheduleTranslations(3, { gl: { title: "Apertura", description: "" } }),
    "PUT",
    "/api/schedule/3/translations",
    { translations: { gl: { title: "Apertura", description: "" } } },
  ],
  [
    "keeps the RSVP settings the form does not edit",
    () => schedule.saveScheduleRsvp(3, rsvp, { enabled: false, roleIds: [2] }),
    "PUT",
    "/api/schedule/3/rsvp",
    { ...rsvp, enabled: false, roleIds: [2] },
  ],
  [
    "adds an owner",
    () => schedule.addScheduleOwner(3, { userId: 9 }),
    "POST",
    "/api/schedule/3/owners",
    { userId: 9 },
  ],
  [
    "removes an owner",
    () => schedule.removeScheduleOwner(3, 5),
    "DELETE",
    "/api/schedule/3/owners/5",
    undefined,
  ],
  [
    "creates an announcement",
    () => announcements.createAnnouncement(announcement),
    "POST",
    "/api/announcements",
    announcement,
  ],
  [
    "edits an announcement",
    () => announcements.updateAnnouncement(4, announcement),
    "PUT",
    "/api/announcements/4",
    announcement,
  ],
  [
    "deletes an announcement",
    () => announcements.deleteAnnouncement(4),
    "DELETE",
    "/api/announcements/4",
    undefined,
  ],
])("%s (H45, H50)", async (_name, send, method, path, body) => {
  await send();
  expect(mockApiFetch).toHaveBeenCalledTimes(1);
  const [sentPath, init] = mockApiFetch.mock.calls[0];
  expect([init.method, sentPath]).toEqual([method, path]);
  expect(init.body === undefined ? undefined : JSON.parse(init.body)).toEqual(body);
});

it.each([
  [
    () => announcements.fetchAnnouncementRecipientCandidates("a & b"),
    "/api/announcements/recipient-candidates?q=a%20%26%20b&limit=8",
  ],
  [
    () => schedule.fetchScheduleOwnerCandidates("a & b"),
    "/api/schedule/owner-candidates?q=a%20%26%20b&limit=8",
  ],
])("searches people by whatever was typed (H45, H50)", async (search, path) => {
  await expect(search()).resolves.toEqual(["found"]);
  expect(mockApiFetch).toHaveBeenCalledWith(path);
});
