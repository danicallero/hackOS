import { describe, expect, it } from "vitest";
import email from "../locales/en/email.json";
import { OPTIONAL_CATEGORIES, optionalCategories, QUEUE_CATEGORY } from "./notification-channels";
import { notificationDestination, notificationIds } from "./notification-destinations";

describe("notificationIds (H50, H51)", () => {
  it("reads the ids beside the vars, inside them and in a push's flat data", () => {
    expect(notificationIds({ entryId: 1, vars: { challengeId: 2 } })).toEqual({
      entryId: 1,
      challengeId: 2,
    });
    expect(notificationIds({ category: "helpdesk", requestId: 9 })).toEqual({ requestId: 9 });
  });

  it("lets nothing else through", () => {
    expect(
      notificationIds({
        actorId: 3,
        requestId: "9",
        roomId: -1,
        vars: { decisionDetails: "https://hackos.test/#token=secret", entryId: 0 },
      }),
    ).toEqual({});
    expect(notificationIds(null)).toEqual({});
  });
});

const READ_HERE = null;

type Sent = [
  template: string,
  category: string,
  ids: object,
  mobile: [pathname: string, params?: object] | null,
  web: string | null,
];

const MY_QUEUE: Sent[3] = ["/(tabs)/queue"];
const TEAM: Sent[3] = ["/(tabs)/others/team/[entryId]", { entryId: "4", roomId: "3" }];
const HELP: Sent[3] = ["/help-desk/request/[id]", { id: "9" }];
const HELP_WEB = "/help-desk/requests/9";
const DELIVERY = { campaignId: 11, deliveryId: 12 };
const DELIVERY_WEB = "/campaigns/11/deliveries/12";

const APPLICATION: Sent[3] = ["/others/my-applications/[id]", { id: "5" }];

/** Every template that reaches an inbox or a phone, as its sender writes it. */
const SENT: Sent[] = [
  ["queue.precall", "queue", { projectId: 6 }, MY_QUEUE, "/my-project/6"],
  ["queue.called", "queue", { projectId: 6 }, MY_QUEUE, "/my-project/6"],
  ["queue.enter", "queue", { projectId: 6 }, MY_QUEUE, "/my-project/6"],
  ["queue.message", "queue", { projectId: 6 }, MY_QUEUE, "/my-project/6"],
  // Staff notices go only to phones.
  ["queue.staff.called", "queue.staff", { entryId: 4, roomId: 3 }, TEAM, READ_HERE],
  ["queue.staff.enter", "queue.staff", { entryId: 4, roomId: 3 }, TEAM, READ_HERE],
  ["project.invite", "project", { projectId: 6 }, ["/queue/invites"], "/my-project"],
  [
    "application.waitlisted",
    "application",
    { applicationId: 5 },
    APPLICATION,
    "/my-applications/5",
  ],
  ["application.decision", "application", { applicationId: 5 }, APPLICATION, "/my-applications/5"],
  ["schedule.reminder", "schedule:7", {}, ["/schedule/[id]", { id: "7" }], "/timetable"],
  ["rsvp.reminder", "schedule", {}, ["/others/rsvps"], "/settings/profile?tab=attendance"],
  ["helpdesk.request", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["helpdesk.requestOther", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["helpdesk.onMyWay", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["helpdesk.meetAt", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["helpdesk.released", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["helpdesk.cancelled", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["helpdesk.resolved", "helpdesk", { requestId: 9 }, HELP, HELP_WEB],
  ["campaign.scheduleFailed", "campaigns", DELIVERY, READ_HERE, DELIVERY_WEB],
  ["campaign.postNotPublished", "campaigns", DELIVERY, READ_HERE, DELIVERY_WEB],
  ["campaign.postInDoubt", "campaigns", DELIVERY, READ_HERE, DELIVERY_WEB],
  [
    "campaign.reviewRequested",
    "campaigns",
    { ...DELIVERY, enterpriseId: 7 },
    READ_HERE,
    "/sponsor-logistics?tab=company&company=7&post=12",
  ],
  ["campaign.reviewApproved", "campaigns", DELIVERY, READ_HERE, DELIVERY_WEB],
  ["campaign.reviewChanges", "campaigns", DELIVERY, READ_HERE, DELIVERY_WEB],
  ["generic", "announcements", { announcementId: 2 }, READ_HERE, READ_HERE],
];

const EMAIL_ONLY =
  /^(?:auth|event)\.|^placeReminder$|^newYear$|^application\.(?:returned|draftReminder|confirmation|duplicate)/;

function templatesOf(node: object, path: string[] = []): string[] {
  if ("subject" in node || "title" in node) return [path.join(".")];
  return Object.entries(node).flatMap(([key, child]) =>
    child && typeof child === "object" ? templatesOf(child, [...path, key]) : [],
  );
}

describe("where each notice leads (H50, H51)", () => {
  it.each(SENT)("%s", (template, category, ids, mobile, web) => {
    const expected = {
      mobile: mobile && { pathname: mobile[0], ...(mobile[1] ? { params: mobile[1] } : {}) },
      web,
    };
    expect(notificationDestination({ category, payload: { template, ...ids } })).toEqual(expected);
    // The same from the flat data of its push.
    expect(notificationDestination({ category, payload: { ...ids, category, template } })).toEqual(
      expected,
    );
  });

  it("has an answer for every template there is", () => {
    const short = templatesOf(email.push).map((text) => text.replace(/\.accepted$/, ""));
    const long = templatesOf(email.mail).filter((template) => !EMAIL_ONLY.test(template));
    expect([...new Set([...short, ...long])].sort()).toEqual(
      SENT.map(([template]) => template).sort(),
    );
  });

  it("sends nothing that the settings do not list (H51)", () => {
    const ruled = [QUEUE_CATEGORY, "queue.staff"];
    for (const [, category] of SENT) {
      const [kind = category] = category.split(":");
      expect([...Object.keys(OPTIONAL_CATEGORIES), ...ruled]).toContain(kind);
    }
  });

  it("offers the notices of campaigns only to whoever sends them (#1420)", () => {
    const offered = (getsCampaigns: boolean) => optionalCategories({ getsCampaigns });
    expect(offered(true)).toEqual(Object.keys(OPTIONAL_CATEGORIES));
    expect(offered(true).filter((category) => !offered(false).includes(category))).toEqual([
      "campaigns",
    ]);
  });

  it("leads a challenge's alert to the challenge", () => {
    expect(
      notificationDestination({ category: "challenge", payload: { vars: { challengeId: 8 } } }),
    ).toEqual({
      mobile: { pathname: "/projects/challenge", params: { challengeId: "8" } },
      web: "/challenge/8",
    });
  });

  it("keeps older notices, sent without their id, on the page above", () => {
    const old = (category: string) => notificationDestination({ category, payload: null });
    expect(old("queue").web).toBe("/my-project");
    expect(old("application")).toEqual({
      mobile: { pathname: "/others/my-applications" },
      web: "/my-applications",
    });
    expect(old("helpdesk")).toEqual({ mobile: null, web: null });
    expect(old("queue.staff")).toEqual({ mobile: null, web: null });
    expect(old("challenge")).toEqual({ mobile: null, web: null });
  });
});
