import type {
  CampaignAudienceCount,
  CampaignAudienceOptions,
  CampaignAudiencePerson,
} from "@hackos/shared/campaign-audience";
import type {
  CampaignDeliveryDetail,
  CampaignRecipientPage,
  CampaignScheduledSend,
  CampaignSend,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { fireEvent, getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { formatEventDate, toDatetimeLocal } from "@/lib/datetime";
import { getEventTimeZone } from "@/lib/event-time";
import { toast } from "@/lib/toast";
import { setupEditorPage } from "../editor-test-kit";
import CampaignDeliveryPage from "./[deliveryId]/page";
import { PROGRESS_EVERY_MS } from "./[deliveryId]/send-progress";
import { SCHEDULE_LOOK_MS } from "./[deliveryId]/use-schedule-watch";
import {
  approved,
  audience,
  audienceOptions,
  campaign,
  delivery,
  refusal,
  text,
} from "./delivery-test-data";

const view = vi.hoisted(() => ({ caps: new Set<string>(), router: { push: vi.fn() } }));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => view.router,
  useParams: () => ({ id: "7", deliveryId: "5" }),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => view.caps.has(capability),
  useMe: () => ({ email: "alba@example.com" }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));

const { CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE, CAMPAIGNS_SEND } = CAPABILITIES;
const nobodyLeftOut = {
  review_account: 0,
  account_closed: 0,
  no_verified_address: 0,
  address_bounced: 0,
  no_consent: 0,
  duplicate_address: 0,
};
const range = (from: number) => ({ from, to: from + 4 });

const counted = (changes: Partial<CampaignAudienceCount> = {}): CampaignAudienceCount => ({
  recipients: range(120),
  leftOut: {
    review_account: range(0),
    account_closed: range(0),
    no_verified_address: range(0),
    address_bounced: range(0),
    no_consent: range(35),
    duplicate_address: range(0),
  },
  smallGroups: 0,
  promotionalConsentApplied: true,
  ...changes,
});

const recipients = (total: number): CampaignRecipientPage => ({
  items: total > 0 ? [{ name: "Iria", surname: "Castro", language: "gl" }] : [],
  total,
  leftOut: { ...nobodyLeftOut, no_consent: 9 },
  editions: [{ eventKey: "e2027", name: "E2027" }],
});

const sendOf = (changes: Partial<CampaignSend> = {}): CampaignSend => ({
  revision: 4,
  status: "sending",
  stopReason: null,
  startedBy: { name: "Noa", surname: "Lago" },
  startedAt: "2026-12-01T10:00:00.000Z",
  stoppedAt: null,
  waiting: 80,
  accepted: 41,
  unconfirmed: 0,
  failed: 0,
  leftOut: { no_consent: 9 },
  results: null,
  ...changes,
});

const iria = { id: 31, name: "Iria", surname: "Castro", email: "iria@example.com" };
const brais = { id: 32, name: "Brais", surname: null, email: "brais@example.com" };

const options: CampaignAudienceOptions = {
  ...audienceOptions,
  applications: [{ id: 2, name: "Hackers" }],
  roles: [{ id: 3, name: "Volunteer" }],
};
const withPast: CampaignAudienceOptions = {
  ...options,
  pastEditions: [
    { eventKey: "e2026", name: "E2026" },
    { eventKey: "e2025", name: "E2025" },
  ],
  canUsePastEditions: true,
};

const stored = {
  options,
  campaign: campaign(),
  delivery: approved(),
  count: counted(),
  recipients: recipients(121) as CampaignRecipientPage | ApiError,
  send: sendOf(),
  people: [iria] as CampaignAudiencePerson[] | ApiError,
};
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);
const { button, input, saveButton, render, noButton, press, choose, shows, hides, save, person } =
  setupEditorPage();
let answerPost: (path: string) => unknown;

function answer(path: string): unknown {
  if (path.endsWith("/deliveries/5")) return stored.delivery;
  if (path.endsWith("/audience/options")) {
    return stored.options;
  }
  if (path.endsWith("/audience/people")) {
    if (stored.people instanceof ApiError) throw stored.people;
    return { items: stored.people };
  }
  if (path.endsWith("/recipients")) {
    if (stored.recipients instanceof ApiError) throw stored.recipients;
    return stored.recipients;
  }
  if (path.endsWith("/send")) return stored.send;
  return stored.campaign;
}

const open = () => render(<CampaignDeliveryPage />);
const posts = (action: string) => post.mock.calls.filter(([path]) => path.endsWith(action));
const lastChanges = () => patch.mock.calls.at(-1)?.[1];
const can = (...capabilities: string[]) => {
  view.caps = new Set(capabilities);
};
const openReview = async () => {
  await open();
  await press("campaignSendReview");
};

beforeEach(() => {
  can(CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE, CAMPAIGNS_SEND);
  Object.assign(stored, {
    campaign: campaign(),
    delivery: approved(),
    count: counted(),
    recipients: recipients(121),
    send: sendOf(),
    people: [iria],
    options,
  });
  get.mockImplementation((async (path: string) => answer(path)) as typeof api.get);
  answerPost = () => stored.delivery;
  post.mockImplementation((async (path: string) => {
    if (path.endsWith("/audience/count")) return stored.count;
    if (path.endsWith("/email-preview")) return new Promise(() => {});
    return answerPost(path);
  }) as typeof api.post);
});

describe("who an email is for (#1420)", () => {
  it("is built from groups, and saved only once each has its values", async () => {
    stored.delivery = delivery(undefined, { audience: null });
    await open();
    expect(posts("/audience/count")).toHaveLength(0);
    await press("campaignAudienceAddInclude");
    await choose("menuitem", "campaignAudience_role");
    shows("campaignAudienceGroupEmpty");
    expect(saveButton().disabled).toBe(true);
    await choose("combobox", /campaignAudience_role/);
    await choose("option", "Volunteer");
    await act(async () => person.user.keyboard("{Escape}"));
    hides("campaignAudienceGroupEmpty");
    patch.mockResolvedValue(delivery(undefined, { revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({
      basedOn: 3,
      audience: { version: 1, include: [{ type: "role", roleIds: [3] }], exclude: [] },
    });
  });

  it("needs someone to include when there is only someone to exclude", async () => {
    stored.delivery = delivery(undefined, { audience: null });
    await open();
    await press("campaignAudienceAddExclude");
    await choose("menuitem", "campaignAudience_checked_in");
    shows("campaignAudienceNobody");
    expect(saveButton().disabled).toBe(true);
    await press("removeItemLabel campaignAudience_checked_in");
    expect(saveButton()).toBeNull();
  });

  it("is taken away when its last group is", async () => {
    stored.delivery = delivery();
    await open();
    await press("removeItemLabel campaignAudience_attendance");
    patch.mockResolvedValue(delivery(undefined, { audience: null, revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({ basedOn: 3, audience: null });
  });

  it("says about how many it reaches, who is left out, and what is not counted", async () => {
    stored.count = counted({ smallGroups: 1 });
    await open();
    shows("campaignAudienceReach 120 124");
    shows("campaignLeftOut_no_consent");
    hides("campaignLeftOut_account_closed");
    shows("campaignAudienceReachUncounted campaignAudienceSmallGroups 1");
    expect(posts("/audience/count")[0]?.[1]).toEqual(audience);
  });

  it("can go to everyone, also to who does not accept promotional email", async () => {
    stored.delivery = delivery();
    await open();
    await choose("checkbox", "campaignAudienceEveryone");
    patch.mockResolvedValue(delivery(undefined, { revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({ basedOn: 3, audience: { ...audience, purpose: "event" } });
  });

  it("does not let past editions in without their consent", async () => {
    stored.options = withPast;
    stored.delivery = delivery(undefined, ofEditions("e2027", "e2025"));
    await open();
    await choose("checkbox", "campaignAudienceEveryone");
    shows("campaignAudienceEveryonePast");
    expect(saveButton().disabled).toBe(true);
    await choose("checkbox", "campaignAudienceEveryone");
    hides("campaignAudienceEveryonePast");
  });

  it("does not tell nobody from a few", async () => {
    stored.count = counted({ recipients: range(0) });
    await open();
    shows("campaignAudienceReachFew 5");
  });

  it("names what is gone, and asks for an audience before approving", async () => {
    stored.delivery = delivery(undefined, {
      audience: { ...audience, include: [{ type: "role", roleIds: [99] }] },
      problems: [{ assetId: null, reason: "audience_unavailable" }],
    });
    await open();
    shows("campaignDeliveryProblem_audience_unavailable");
    shows("campaignAudienceGone");
    await press("removeItemLabel campaignAudience_role");
    hides("campaignDeliveryProblem_audience_unavailable");
  });

  const ofEditions = (...editions: string[]) => ({
    audience: { ...audience, include: [{ type: "checked_in" as const, editions }] },
  });

  it("can be people of past editions, and names none for its own", async () => {
    stored.options = withPast;
    stored.delivery = delivery(undefined, { audience: null });
    await open();
    await press("campaignAudienceAddInclude");
    await choose("menuitem", "campaignAudience_checked_in");
    await choose("combobox", "campaignAudience_checked_in, editions");
    await choose("option", "E2027");
    await act(async () => person.user.keyboard("{Escape}"));
    shows("campaignAudienceGroupEmpty");
    expect(saveButton().disabled).toBe(true);
    await choose("combobox", "campaignAudience_checked_in, editions");
    await choose("option", "E2025");
    await choose("option", "E2026");
    await act(async () => person.user.keyboard("{Escape}"));
    patch.mockResolvedValue(delivery(undefined, { revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({ basedOn: 3, ...ofEditions("e2026", "e2025") });
  });

  it("goes back to its own edition without naming it", async () => {
    stored.options = withPast;
    stored.delivery = delivery(undefined, ofEditions("e2027", "e2025"));
    await open();
    await choose("combobox", "campaignAudience_checked_in, editions");
    await choose("option", "E2025");
    await act(async () => person.user.keyboard("{Escape}"));
    patch.mockResolvedValue(delivery(undefined, { revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({
      basedOn: 3,
      audience: { ...audience, include: [{ type: "checked_in" }] },
    });
  });

  it("offers no past edition without the permission, only what was already chosen", async () => {
    stored.options = { ...withPast, canUsePastEditions: false };
    stored.delivery = delivery();
    await open();
    expect(queryByRole(document.body, "combobox", { name: /editions/ })).toBeNull();
    await press("campaignAudienceAddInclude");
    await choose("menuitem", "campaignAudience_checked_in");
    expect(queryByRole(document.body, "combobox", { name: /editions/ })).toBeNull();
  });

  it("names the editions of an approved email, and the ones that are gone", async () => {
    stored.options = withPast;
    stored.delivery = approved(undefined, ofEditions("e2025", "e1999"));
    await open();
    shows("campaignAudience_checked_in: E2025, campaignAudienceGone");
  });

  const byHand = (...userIds: number[]) => ({
    audience: { ...audience, include: [{ type: "people" as const, userIds }] },
  });
  const names = () => get.mock.calls.filter(([path]) => path.endsWith("/audience/people"));

  it("can be people chosen one by one, who are not counted", async () => {
    stored.delivery = delivery(undefined, { audience: null });
    await open();
    await press("campaignAudienceAddInclude");
    await choose("menuitem", "campaignAudience_people");
    await choose("combobox", "campaignAudience_people");
    shows("typeToSearchUsers");
    await act(async () => person.user.keyboard("iria"));
    await vi.waitFor(() => shows("Iria Castro, iria@example.com"));
    expect(names().map(([, options]) => options?.query)).toEqual([{ q: "iria" }]);
    await choose("option", "Iria Castro, iria@example.com");
    shows("iria@example.com");
    expect(posts("/audience/count")).toHaveLength(0);
    patch.mockResolvedValue(delivery(undefined, { ...byHand(31), revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({ basedOn: 3, ...byHand(31) });
    expect(names()).toHaveLength(1);
  });

  it("names who was chosen, says who is gone and lets each one be removed", async () => {
    stored.people = [iria, brais];
    stored.delivery = delivery(undefined, byHand(31, 32, 33));
    await open();
    expect(names()[0]?.[1]?.query).toEqual({ ids: "31,32,33" });
    shows("Iria Castro");
    await press("removeItemLabel campaignAudienceGone");
    await press("removeItemLabel Iria Castro");
    patch.mockResolvedValue(delivery(undefined, { ...byHand(32), revision: 4 }));
    await save();
    expect(lastChanges()).toEqual({ basedOn: 3, ...byHand(32) });
  });

  it("says that the people chosen by hand are apart from the number", async () => {
    stored.delivery = delivery(undefined, {
      audience: { ...audience, exclude: [{ type: "people", userIds: [31] }] },
    });
    await open();
    shows("campaignAudienceReachUncounted campaignAudiencePeopleApart 1");
  });

  it("only tells how many they are to someone who cannot send", async () => {
    can(CAMPAIGNS_READ, CAMPAIGNS_WRITE);
    stored.delivery = delivery(undefined, byHand(31, 32));
    await open();
    shows("campaignAudiencePeople 2");
    expect(names()).toHaveLength(0);
    await press("removeItemLabel campaignAudience_people");
    await press("campaignAudienceAddInclude");
    expect(queryByRole(document.body, "menuitem", { name: "campaignAudience_people" })).toBeNull();
  });

  it("names them in an approved email", async () => {
    stored.delivery = approved(undefined, byHand(31));
    await open();
    shows("Iria Castro");
  });

  it("says when their names cannot be read, and reads them again", async () => {
    stored.people = new ApiError(500, "internal", "raw");
    stored.delivery = approved(undefined, byHand(31));
    await open();
    hides("Iria Castro");
    stored.people = [iria];
    await press("retry");
    shows("Iria Castro");
  });

  it("does not say that people are gone when their names cannot be read", async () => {
    stored.people = new ApiError(500, "internal", "raw");
    stored.delivery = delivery(undefined, byHand(31));
    await open();
    shows("campaignAudienceNotLoaded");
    hides("campaignAudienceGone");
    stored.people = [iria];
    await press("retry");
    shows("Iria Castro");
  });

  it("is only read once the email is approved", async () => {
    await open();
    shows("campaignAudience_attendance: onboardingKindParticipant");
    noButton("campaignAudienceAddInclude");
  });
});

describe("a test of an email (#1420)", () => {
  const openTest = async () => {
    stored.delivery = delivery({ en: text(), gl: text() });
    await open();
    await press("campaignEmailTest");
  };
  const submit = () =>
    act(async () => {
      const panel = getByRole(document.body, "dialog");
      await person.user.click(getByRole(panel, "button", { name: "campaignEmailTest" }));
    });

  it("goes to me by default, in the languages that are left", async () => {
    await openTest();
    await choose("checkbox", "GL");
    answerPost = () => ({ revision: 3, messages: 1 });
    await submit();
    expect(posts("/email-test").map(([, body]) => body)).toEqual([
      { to: ["alba@example.com"], languages: ["en"] },
    ]);
    expect(vi.mocked(toast.success).mock.calls[0]?.[0]).toBe("campaignEmailTestQueued 1");
    expect(queryByRole(document.body, "dialog")).toBeNull();
  });

  it("names the addresses the API refused by position", async () => {
    await openTest();
    await act(async () => person.user.type(input("campaignEmailTestTo"), ", brais@example.com"));
    answerPost = () => {
      throw new ApiError(400, "validation", "raw", {
        code: "campaign_email_test_recipient_refused",
        refused: [1],
      });
    };
    await submit();
    shows("campaignEmailTestRefused brais@example.com");
    await act(async () => person.user.type(input("campaignEmailTestTo"), "x"));
    hides(/^campaignEmailTestRefused/);
  });

  it("does not send what is not an address, or more than five", async () => {
    await openTest();
    const field = input("campaignEmailTestTo");
    await act(async () => person.user.type(field, " nope"));
    shows("campaignEmailTestNotAddress nope");
    await act(async () => person.user.clear(field));
    await act(async () => person.user.click(field));
    await act(async () =>
      person.user.paste([1, 2, 3, 4, 5, 6].map((n) => `p${n}@example.com`).join(",")),
    );
    shows("campaignEmailTestTooMany 5");
    await submit();
    expect(posts("/email-test")).toHaveLength(0);
  });

  it("warns that unsaved changes are not in it", async () => {
    stored.delivery = delivery();
    await open();
    await act(async () => person.user.type(input("campaignEmailSubject"), "!"));
    await press("campaignEmailTest");
    shows("campaignEmailTestSaved");
  });
});

describe("sending an email (#1420)", () => {
  it("shows who gets it, and sends to that exact number of that revision", async () => {
    await openReview();
    expect(getByRole(document.body, "dialog").textContent).toContain("Iria CastroGL");
    expect(post.mock.calls.some(([path]) => path.endsWith("/send"))).toBe(false);
    answerPost = () => sendOf();
    await press("campaignSendTo 121");
    expect(posts("/send").map(([, body]) => body)).toEqual([{ revision: 4, recipients: 121 }]);
    expect(queryByRole(document.body, "dialog")).toBeNull();
    shows("campaignEmailWasSent");
    noButton("campaignSendReview");
    noButton("campaignEmailCancel");
    noButton("edit");
  });

  it("says which editions the people come from", async () => {
    stored.recipients = {
      ...recipients(121),
      editions: [
        { eventKey: "e2026", name: "E2026" },
        { eventKey: "e2025", name: "E2025" },
      ],
    };
    await openReview();
    shows("E2026, E2025");
  });

  it("asks to confirm again when the number has changed", async () => {
    await openReview();
    answerPost = () => {
      stored.recipients = recipients(122);
      throw refusal("campaign_send_recipients_changed");
    };
    await press("campaignSendTo 121");
    shows("apiError_campaign_send_recipients_changed");
    answerPost = () => sendOf();
    await press("campaignSendTo 122");
    expect(posts("/send").at(-1)?.[1]).toEqual({ revision: 4, recipients: 122 });
  });

  it("never offers the old number again when it changes on another page", async () => {
    await openReview();
    await press("next");
    answerPost = () => {
      stored.recipients = recipients(122);
      throw refusal("campaign_send_recipients_changed");
    };
    let answerPages = () => {};
    const waiting = new Promise<void>((resolve) => {
      answerPages = resolve;
    });
    get.mockImplementation((async (path: string) => {
      if (path.endsWith("/recipients")) await waiting;
      return answer(path);
    }) as typeof api.get);
    await press("campaignSendTo 121");
    noButton("campaignSendTo 121");
    await act(async () => answerPages());
    button("campaignSendTo 122");
    expect(get.mock.calls.at(-1)?.[1]).toMatchObject({ query: { offset: 0 } });
  });

  it("cannot be sent to nobody", async () => {
    stored.recipients = recipients(0);
    await openReview();
    shows("campaignSendNobody");
    expect((button("send") as HTMLButtonElement).disabled).toBe(true);
  });

  it("goes back to the email when someone changed or sent it meanwhile", async () => {
    await openReview();
    answerPost = () => {
      stored.delivery = approved(undefined, {
        send: { status: "sending", startedAt: "2026-12-01T10:00:00.000Z" },
      });
      throw refusal("campaign_delivery_sent");
    };
    await press("campaignSendTo 121");
    expect(vi.mocked(toast.error).mock.calls[0]?.[0]).toBe("apiError_campaign_delivery_sent");
    expect(queryByRole(document.body, "dialog")).toBeNull();
    shows("campaignEmailWasSent");
  });

  it("says why an approved email cannot go out any more", async () => {
    stored.delivery = approved(undefined, {
      problems: [{ assetId: null, reason: "audience_unavailable" }],
    });
    await open();
    shows("campaignSendBlocked");
    expect((button("campaignSendReview") as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ["someone who cannot send", () => can(CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE)],
    ["a draft", () => Object.assign(stored, { delivery: delivery() })],
    ["an archived campaign", () => Object.assign(stored, { campaign: campaign("archived") })],
  ])("is not offered to %s", async (_case, arrange) => {
    arrange();
    await open();
    noButton("campaignSendReview");
  });
});

describe("a send under way (#1420)", () => {
  const underWay = (changes: Partial<CampaignDeliveryDetail> = {}) =>
    approved(undefined, {
      send: { status: "sending", startedAt: "2026-12-01T10:00:00.000Z" },
      ...changes,
    });
  const row = (label: string) =>
    [...document.querySelectorAll("dt")].find((term) => term.textContent === label)
      ?.nextElementSibling?.textContent;

  it("reads its numbers again until it finishes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      stored.delivery = underWay();
      await open();
      expect(row("campaignSendAccepted")).toBe("41");
      stored.send = sendOf({ status: "finished", waiting: 0, accepted: 119, unconfirmed: 2 });
      await act(async () => vi.advanceTimersByTimeAsync(PROGRESS_EVERY_MS));
      expect(row("campaignSendAccepted")).toBe("119");
      shows("campaignSendUnconfirmedHint");
      noButton("campaignSendStop");
      const reads = get.mock.calls.length;
      await act(async () => vi.advanceTimersByTimeAsync(PROGRESS_EVERY_MS * 3));
      expect(get.mock.calls).toHaveLength(reads);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops only after confirming it", async () => {
    stored.delivery = underWay();
    await open();
    await press("campaignSendStop");
    expect(posts("/send/stop")).toHaveLength(0);
    answerPost = () => sendOf({ status: "stopped", stopReason: "requested", waiting: 0 });
    await press("campaignSendStop");
    expect(posts("/send/stop")).toHaveLength(1);
    shows("campaignSendStop_requested");
  });

  it("does not say it was stopped when the last message had already gone out", async () => {
    stored.delivery = underWay();
    await open();
    await press("campaignSendStop");
    answerPost = () => sendOf({ status: "finished", waiting: 0, accepted: 121 });
    await press("campaignSendStop");
    expect(toast.success).not.toHaveBeenCalled();
    expect(vi.mocked(toast.info).mock.calls[0]?.[0]).toBe("campaignSendHadFinished");
    expect(row("campaignSendAccepted")).toBe("121");
  });

  it("leaves only the closed accounts out of the copy, and says how many", async () => {
    const people = (...userIds: number[]) => ({
      audience: { ...audience, include: [{ type: "people" as const, userIds }] },
    });
    stored.delivery = underWay(people(31, 32));
    await open();
    answerPost = () => delivery({}, { id: 9, revision: 1, audience: null });
    patch
      .mockRejectedValueOnce(refusal("campaign_audience_group_unavailable", 400, { userIds: [32] }))
      .mockResolvedValue(delivery(undefined, { id: 9, revision: 2 }));
    await press("campaignEmailCopy");
    expect(lastChanges()).toMatchObject(people(31));
    expect(toast.success).not.toHaveBeenCalled();
    expect(vi.mocked(toast.warning).mock.calls[0]?.[0]).toBe("campaignEmailCreatedWithoutPeople 1");
  });

  it("creates the copy without recipients when all of them were closed accounts", async () => {
    stored.delivery = underWay({
      audience: { ...audience, include: [{ type: "people", userIds: [31] }] },
    });
    await open();
    answerPost = () => delivery({}, { id: 9, revision: 1, audience: null });
    patch
      .mockRejectedValueOnce(refusal("campaign_audience_group_unavailable", 400, { userIds: [31] }))
      .mockResolvedValue(delivery(undefined, { id: 9, revision: 2 }));
    await press("campaignEmailCopy");
    expect(lastChanges()).not.toHaveProperty("audience");
    expect(vi.mocked(toast.warning).mock.calls[0]?.[0]).toBe("campaignEmailCreatedWithoutAudience");
  });

  it.each([
    "campaign_audience_group_unavailable",
    "campaign_audience_application_forbidden",
    "campaign_audience_people_forbidden",
    "campaign_audience_editions_forbidden",
  ])("keeps the text in the copy when its audience is refused: %s", async (reason) => {
    stored.delivery = underWay();
    await open();
    answerPost = () => delivery({}, { id: 9, revision: 1, audience: null });
    patch
      .mockRejectedValueOnce(refusal(reason))
      .mockResolvedValue(delivery(undefined, { id: 9, revision: 2 }));
    await press("campaignEmailCopy");
    expect(lastChanges()).toEqual({ basedOn: 1, email: { en: text() } });
    expect(toast.success).not.toHaveBeenCalled();
    expect(vi.mocked(toast.warning).mock.calls[0]?.[0]).toBe("campaignEmailCreatedWithoutAudience");
    expect(view.router.push).toHaveBeenCalledWith("/campaigns/7/deliveries/9");
  });

  it("takes its content to another email, with its audience", async () => {
    stored.delivery = underWay();
    await open();
    answerPost = () => delivery({}, { id: 9, revision: 1, audience: null });
    patch.mockResolvedValue(delivery(undefined, { id: 9, revision: 2 }));
    await press("campaignEmailCopy");
    expect(lastChanges()).toEqual({ basedOn: 1, email: { en: text() }, audience });
  });

  it("shows no numbers to someone who only reads", async () => {
    can(CAMPAIGNS_READ);
    stored.delivery = underWay();
    await open();
    shows("campaignSendSending");
    hides("campaignSendAccepted");
    expect(get.mock.calls.some(([path]) => path.endsWith("/send"))).toBe(false);
  });

  it("says what the mail service reported", async () => {
    stored.delivery = underWay();
    stored.send = sendOf({
      status: "finished",
      waiting: 0,
      accepted: 121,
      results: {
        delivered: 118,
        bouncedTemporary: 0,
        bouncedPermanent: 2,
        rejected: 0,
        complained: 0,
        unreported: 1,
      },
    });
    await open();
    expect(row("campaignResultDelivered")).toBe("118");
    expect(row("campaignResultBouncedPermanent")).toBe("2");
    expect(row("campaignResultComplained")).toBeUndefined();
  });

  it("does not read silence from the mail service as zero", async () => {
    stored.delivery = underWay();
    stored.send = sendOf({ status: "finished", waiting: 0 });
    await open();
    shows("campaignResultsNone");
  });
});

describe("a scheduled email (#1420)", () => {
  const MINUTE_MS = 60_000;
  const timeZone = getEventTimeZone();
  const inMinutes = (minutes: number) =>
    new Date(Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS + minutes * MINUTE_MS).toISOString();
  const scheduled = (changes: Partial<CampaignScheduledSend> = {}): CampaignScheduledSend => ({
    id: 11,
    revision: 4,
    status: "scheduled",
    schedule: { at: inMinutes(60), timeZone },
    error: null,
    author: { name: "Noa", surname: "Lago" },
    createdAt: "2026-12-01T10:00:00.000Z",
    finishedAt: null,
    ...changes,
  });
  const goesOut = (at: string) => `campaignGoesOut ${formatEventDate(at, "en", "dateTime")}`;
  const writeTime = (at: string) => writeClock(...splitClock(toDatetimeLocal(at)));
  const splitClock = (local: string): [string, string] => {
    const [day = "", time = ""] = local.split("T");
    return [day, time];
  };
  const writeClock = async (day: string, time: string) => {
    const panel = getByRole(document.body, "dialog");
    const [dayBox, timeBox] = panel.querySelectorAll<HTMLInputElement>("input[type=text]");
    for (const [box, written] of [
      [dayBox, day],
      [timeBox, time],
    ] as const) {
      if (!box) throw new Error("The dialog has no date and time");
      await act(async () => {
        fireEvent.change(box, { target: { value: written } });
        fireEvent.focusOut(box);
      });
    }
  };
  const waiting = () => approved(undefined, { scheduledSend: scheduled() });

  it("goes out at the chosen time, to the number that was seen", async () => {
    await open();
    await press("campaignSchedule");
    expect((button("campaignScheduleTo 121") as HTMLButtonElement).disabled).toBe(true);
    const at = inMinutes(90);
    await writeTime(at);
    const answered = scheduled({ schedule: { at, timeZone } });
    answerPost = () => answered;
    await press("campaignScheduleTo 121");
    expect(posts("/scheduled-sends").map(([, body]) => body)).toEqual([
      { revision: 4, recipients: 121, schedule: { at, timeZone } },
    ]);
    expect(posts("/send")).toHaveLength(0);
    shows(goesOut(at));
    noButton("campaignSendReview");
    noButton("campaignEmailCancel");
    noButton("edit");
  });

  it.each([
    [-5, "apiError_campaign_schedule_past"],
    [91 * 24 * 60, "apiError_campaign_schedule_too_far 90"],
  ])("cannot go out %i minutes from now", async (minutes, problem) => {
    await open();
    await press("campaignSchedule");
    await writeTime(inMinutes(minutes));
    shows(problem);
    expect((button("campaignScheduleTo 121") as HTMLButtonElement).disabled).toBe(true);
  });

  it("changes its time without another approval", async () => {
    stored.delivery = waiting();
    await open();
    await press("campaignReschedule");
    const at = inMinutes(120);
    await writeTime(at);
    answerPost = () => scheduled({ id: 12, schedule: { at, timeZone } });
    await press("campaignScheduleTo 121");
    expect(posts("/scheduled-sends/11/reschedule").map(([, body]) => body)).toEqual([
      { recipients: 121, schedule: { at, timeZone } },
    ]);
    shows(goesOut(at));
  });

  it("never takes the old time under one that cannot be read", async () => {
    const delivery = waiting();
    stored.delivery = delivery;
    await open();
    await press("campaignReschedule");
    const [day] = splitClock(toDatetimeLocal(delivery.scheduledSend?.schedule.at ?? ""));
    await writeClock(day, "25:00");
    await press("campaignScheduleTo 121");
    expect(posts("/reschedule")).toHaveLength(0);
    button("campaignScheduleTo 121");
  });

  it("no longer says why it failed once it is approved again", async () => {
    const failed = scheduled({
      status: "failed",
      error: "campaign_schedule_unauthorized",
      finishedAt: "2026-11-30T10:00:00.000Z",
    });
    stored.delivery = approved(undefined, { scheduledSend: failed });
    await open();
    hides("apiError_campaign_schedule_unauthorized");
    button("campaignSchedule");
  });

  it("can be sent or edited again once the schedule is canceled", async () => {
    stored.delivery = waiting();
    await open();
    answerPost = () => scheduled({ status: "canceled" });
    await press("campaignUnschedule");
    expect(posts("/scheduled-sends/11/cancel")).toHaveLength(1);
    button("campaignSendReview");
  });

  it("shows how it is when it went out before the schedule could be canceled", async () => {
    stored.delivery = waiting();
    await open();
    answerPost = () => {
      stored.delivery = approved(undefined, {
        scheduledSend: scheduled({ status: "started" }),
        send: { status: "sending", startedAt: "2026-12-01T10:00:00.000Z" },
      });
      throw refusal("campaign_send_not_scheduled");
    };
    await press("campaignUnschedule");
    shows("campaignEmailWasSent");
  });

  it("is read again when its time comes, and says why it did not go out", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      stored.delivery = waiting();
      await open();
      const failed = scheduled({ status: "failed", error: "campaign_schedule_unauthorized" });
      stored.delivery = approved(undefined, { scheduledSend: failed });
      await act(async () => vi.advanceTimersByTimeAsync(60 * MINUTE_MS + SCHEDULE_LOOK_MS));
      shows("apiError_campaign_schedule_unauthorized");
      button("campaignSchedule");
    } finally {
      vi.useRealTimers();
    }
  });

  it("only tells when it goes out to someone who cannot send", async () => {
    can(CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE);
    const delivery = waiting();
    stored.delivery = delivery;
    await open();
    shows(goesOut(delivery.scheduledSend?.schedule.at ?? ""));
    noButton("campaignReschedule");
    noButton("campaignUnschedule");
    noButton("edit");
  });
});
