import type { CampaignDeliveryKind, CampaignOutgoingPage } from "@hackos/shared/campaigns";
import { api } from "@/lib/api";
import { fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import type { ServerStateKey } from "@/lib/server-state";
import { addDays, monthWeeks } from "@/lib/typed-date";

/** The most the API gives at once. */
const PAGE_SIZE = 200;
export const UNDATED_PAGE_SIZE = 20;

/** Every list of what goes out: any change to a delivery makes all of them old. */
export const OUTGOING_KEY = ["campaigns", "outgoing"] as const;

type Kind = CampaignDeliveryKind | "all";
const kindQuery = (kind: Kind) => (kind === "all" ? {} : { kind });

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

export const datedKey = (range: { from: string; to: string }, kind: Kind): ServerStateKey => [
  ...OUTGOING_KEY,
  "dated",
  range.from,
  range.to,
  kind,
];
export const undatedKey = (kind: Kind, offset: number): ServerStateKey => [
  ...OUTGOING_KEY,
  "undated",
  kind,
  offset,
];

export const templateItemsKey = (kind: CampaignDeliveryKind): ServerStateKey => [
  ...OUTGOING_KEY,
  "templates",
  kind,
];

const list = (query: Record<string, string | number | boolean | undefined>, signal?: AbortSignal) =>
  api.get<CampaignOutgoingPage>("/api/campaigns/deliveries", { signal, query });

export const outgoingApi = {
  /** All of them, page after page: a day never hides something that goes out. */
  async dated(range: { from: string; to: string }, kind: Kind, signal?: AbortSignal) {
    const items: CampaignOutgoingPage["items"] = [];
    for (;;) {
      const query = { ...range, ...kindQuery(kind), limit: PAGE_SIZE, offset: items.length };
      const page = await list(query, signal);
      items.push(...page.items);
      if (page.items.length < PAGE_SIZE) return items;
    }
  },
  /** What the templates have, to start another one from it. */
  inTemplates: (kind: CampaignDeliveryKind, signal?: AbortSignal) =>
    list({ template: true, dated: false, kind, limit: PAGE_SIZE }, signal),
  undated: (kind: Kind, offset: number, signal?: AbortSignal) =>
    list({ dated: false, ...kindQuery(kind), limit: UNDATED_PAGE_SIZE, offset }, signal),
};
