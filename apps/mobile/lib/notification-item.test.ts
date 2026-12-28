import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  type InboxItem,
  notificationHref,
  notificationKind,
  subjectParts,
} from "./notification-item";

const item = (overrides: Partial<InboxItem>): InboxItem => ({
  id: 1,
  category: "announcements",
  payload: {},
  status: "sent",
  sent_at: null,
  read_at: null,
  created_at: "2026-08-22T12:00:00.000Z",
  actor: null,
  about: null,
  ...overrides,
});
const activity = { kind: "activity" as const, id: 7, type: "meal", logoUrl: null };
const company = { kind: "company" as const, id: 3, name: "Faro", logoUrl: null };

describe("where a notification leads (H50)", () => {
  it.each<[string, Partial<InboxItem>, unknown]>([
    [
      "a help request",
      { category: "helpdesk", payload: { requestId: 4 } },
      { pathname: "/help-desk/request/[id]", params: { id: "4" } },
    ],
    [
      "a reminder",
      { category: "schedule:7", about: activity },
      { pathname: "/schedule/[id]", params: { id: "7" } },
    ],
    ["a deleted activity", { category: "schedule:7" }, null],
    [
      "an invite",
      { category: "project", payload: { template: "project.invite" } },
      { pathname: "/queue/invites" },
    ],
    [
      "a call to a room",
      { category: "queue", about: company, payload: { template: "queue.called" } },
      { pathname: "/(tabs)/queue" },
    ],
    [
      "a challenge's alert",
      { category: "challenge", about: company, payload: { vars: { challengeId: 8 } } },
      { pathname: "/projects/challenge", params: { challengeId: "8" } },
    ],
    ["an announcement", {}, null],
    ["a help request without its number", { category: "helpdesk", payload: null }, null],
  ])("%s", (_, overrides, href) => {
    expect(notificationHref(item(overrides), [])).toEqual(href);
  });

  it("opens My queue where a volunteer has it, under Others (H55)", () => {
    const called = item({ category: "queue", payload: { template: "queue.called" } });
    expect(notificationHref(called, [CAPABILITIES.ACCREDIT_SCAN])).toEqual({
      pathname: "/(tabs)/others/queue",
    });
  });

  it("follows a push to an activity, which carries nothing about it", () => {
    expect(notificationHref({ category: "schedule:7", payload: {} }, [])).toEqual({
      pathname: "/schedule/[id]",
      params: { id: "7" },
    });
  });
});

describe("the names in a subject (H50)", () => {
  const strong = (subject: string, vars?: object) =>
    subjectParts({ vars }, subject)
      .filter((part) => part.strong)
      .map((part) => part.text);

  it("are strong, wherever they are and whatever the language", () => {
    const vars = { inviterName: "Ada", projectName: "Kelp" };
    expect(subjectParts({ vars }, "Ada invites you to Kelp")).toEqual([
      { text: "Ada", strong: true },
      { text: " invites you to ", strong: false },
      { text: "Kelp", strong: true },
    ]);
    expect(strong("Ada te invita a Kelp", vars)).toEqual(["Ada", "Kelp"]);
  });

  it("prefer the longest when one is inside another", () => {
    expect(strong("Kelp forest enters", { teamName: "Kelp forest", roomName: "Kelp" })).toEqual([
      "Kelp forest",
    ]);
  });

  it("give way to the whole subject when it has none", () => {
    expect(strong("Dinner is served")).toEqual(["Dinner is served"]);
    expect(strong("Dinner is served", { roomName: "", target: "is" })).toEqual([
      "Dinner is served",
    ]);
  });
});

it("tells the kinds apart, also under a longer category (H50)", () => {
  const symbol = (category: string, payload: object = {}) =>
    notificationKind({ category, payload }).symbol;
  expect(symbol("schedule:12")).toBe(symbol("schedule"));
  expect(symbol("queue.staff")).toBe(symbol("queue"));
  expect(symbol("queue", { template: "queue.message" })).not.toBe(symbol("queue"));
  expect(symbol("something new")).toBe(symbol("application"));
});
