import type { CampaignDelivery, CampaignScheduledSend } from "@hackos/shared/campaigns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliveryState } from "./campaign-delivery-copy";
import { readSchedule } from "./campaign-schedule";
import { formatEventDate } from "./datetime";
import type { Translate } from "./i18n";

const t = ((key: string, values?: Record<string, unknown>) =>
  [key, ...Object.values(values ?? {})].join(" ")) as Translate;
const zone = "Europe/Madrid";
const read = (written: string) => readSchedule(written, zone, t, "en");

describe("a time written for a schedule (#1420, H45)", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("says when it goes out if the clocks skip it", () => {
    vi.setSystemTime("2027-03-01T10:00:00Z");
    const at = "2027-03-28T01:30:00.000Z";
    expect(read("2027-03-28T02:30")).toEqual({
      schedule: { at, timeZone: zone },
      problem: null,
      note: `campaignScheduleHour_skipped ${formatEventDate(at, "en", "dateTime")}`,
    });
  });

  it("says which one it takes if the clocks repeat it", () => {
    vi.setSystemTime("2027-10-01T10:00:00Z");
    const { schedule, note } = read("2027-10-31T02:30");
    expect(schedule?.at).toBe("2027-10-31T00:30:00.000Z");
    expect(note).toMatch(/^campaignScheduleHour_repeated/);
  });

  it.each([
    "2027-10-31T01:59",
    "2027-10-31T03:00",
    "2027-10-15T02:30",
  ])("has nothing to say about %s", (written) => {
    vi.setSystemTime("2027-10-01T10:00:00Z");
    expect(read(written)).toMatchObject({ problem: null, note: null });
  });
});

describe("the state of an email whose schedule failed (#1420)", () => {
  const scheduledSend = {
    status: "failed",
    error: "campaign_schedule_unauthorized",
    finishedAt: "2027-01-10T10:00:00.000Z",
  } as CampaignScheduledSend;
  const state = (status: CampaignDelivery["status"], approvedAt: string | null) =>
    deliveryState({
      status,
      send: null,
      scheduledSend,
      approval: approvedAt && { by: null, at: approvedAt, unpublishedResult: false },
    } as CampaignDelivery).label;

  it("is that it did not go out, until it is approved again", () => {
    expect(state("approved", "2027-01-09T10:00:00.000Z")).toBe("campaignScheduleNotSent");
    expect(state("draft", null)).toBe("campaignDeliveryDraft");
    expect(state("approved", "2027-01-11T10:00:00.000Z")).toBe("campaignDeliveryApproved");
  });
});
