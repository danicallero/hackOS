import type {
  CampaignDelivery,
  CampaignDeliveryDetail,
  CampaignDeliveryKind,
  CampaignEmailPreview,
  CampaignEmailStart,
  CampaignOutgoingPage,
  CampaignStatus,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { api } from "@/lib/api";
import { isUnpublished } from "@/lib/campaign-posts";
import { waitingSchedule } from "@/lib/campaign-schedule";
import { OUTGOING_KEY } from "@/lib/campaigns";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import type { ServerStateKey } from "@/lib/server-state";
import { addDays, monthWeeks } from "@/lib/typed-date";

/** The most the API gives at once. */
const PAGE_SIZE = 200;
export const UNDATED_PAGE_SIZE = 20;
export const LIST_PAGE_SIZE = 50;

/** Every list of what goes out: any change to a delivery makes all of them old. */

export type OutgoingKind = CampaignDeliveryKind | "all";
export interface OutgoingFilters {
  kind: OutgoingKind;
  status: CampaignStatus;
  q: string;
}
const kindQuery = (kind: OutgoingKind) => (kind === "all" ? {} : { kind });

/** The instants a month's grid starts and ends at, on the event's clock. */
export function gridRange(month: string, timeZone: string): { from: string; to: string } {
  const weeks = monthWeeks(month);
  const first = weeks[0]?.[0] ?? month;
  const last = weeks.at(-1)?.at(-1) ?? month;
  const midnight = (day: string) =>
    fromDatetimeLocal(`${day}T00:00`, timeZone) ?? `${day}T00:00:00.000Z`;
  return { from: midnight(first), to: midnight(addDays(last, 1)) };
}

export const dayOf = (at: string, timeZone: string) =>
  toDatetimeLocal(at, false, timeZone).slice(0, 10);

export const datedKey = (
  range: { from: string; to: string },
  kind: OutgoingKind,
): ServerStateKey => [...OUTGOING_KEY, "dated", range.from, range.to, kind];
export const undatedKey = (kind: OutgoingKind, offset: number): ServerStateKey => [
  ...OUTGOING_KEY,
  "undated",
  kind,
  offset,
];

export const everythingKey = (
  { kind, status, q }: OutgoingFilters,
  offset: number,
): ServerStateKey => [...OUTGOING_KEY, "everything", kind, status, q, offset];
export const placeReminderKey = (language: Language): ServerStateKey => [
  "campaigns",
  "place-reminder",
  language,
];
export const templateItemsKey = (offset: number): ServerStateKey => [
  ...OUTGOING_KEY,
  "templates",
  offset,
];

/** Once it goes out, or has a time to, its day is not a plan any more. */
export const canPlan = (delivery: CampaignDelivery): boolean =>
  delivery.status !== "canceled" &&
  !delivery.send &&
  isUnpublished(delivery) &&
  !waitingSchedule(delivery);

/** What was approved is canceled first, and what went out stays. */
export const canDelete = (delivery: CampaignDelivery): boolean =>
  delivery.status !== "approved" &&
  !delivery.send &&
  isUnpublished(delivery) &&
  !waitingSchedule(delivery);

const list = (query: Record<string, string | number | boolean | undefined>, signal?: AbortSignal) =>
  api.get<CampaignOutgoingPage>("/api/campaigns/deliveries", { signal, query });

export const outgoingApi = {
  /** All of them, page after page: a day never hides something that goes out. */
  async dated(range: { from: string; to: string }, kind: OutgoingKind, signal?: AbortSignal) {
    const items: CampaignOutgoingPage["items"] = [];
    for (;;) {
      const query = { ...range, ...kindQuery(kind), limit: PAGE_SIZE, offset: items.length };
      const page = await list(query, signal);
      items.push(...page.items);
      if (page.items.length < PAGE_SIZE) return items;
    }
  },
  templates: (offset: number, signal?: AbortSignal) =>
    list({ template: true, dated: "any", limit: LIST_PAGE_SIZE, offset }, signal),
  everything: ({ kind, status, q }: OutgoingFilters, offset: number, signal?: AbortSignal) => {
    const archived = status === "archived";
    return list(
      {
        ...{ dated: "any", archived, ...kindQuery(kind), limit: LIST_PAGE_SIZE, offset },
        // An archived template is restored from the same place as the rest.
        ...(archived && { template: "any" }),
        ...(q && { q }),
      },
      signal,
    );
  },
  placeReminder: (language: Language, signal?: AbortSignal) =>
    api.get<CampaignEmailPreview>("/api/campaigns/email-starts/place_reminder/preview", {
      signal,
      query: { language },
    }),
  create: (body: {
    kind: CampaignDeliveryKind;
    name: string;
    plannedOn?: string;
    startFrom?: CampaignEmailStart;
    copyFrom?: { campaignId: number; deliveryId: number };
    isTemplate?: boolean;
  }) => api.post<CampaignDeliveryDetail>("/api/campaigns/deliveries", body),
  undated: (kind: OutgoingKind, offset: number, signal?: AbortSignal) =>
    list({ dated: false, ...kindQuery(kind), limit: UNDATED_PAGE_SIZE, offset }, signal),
};
