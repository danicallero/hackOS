import type {
  CampaignDelivery,
  CampaignEmailTest,
  CampaignRecipientPage,
  CampaignSchedule,
  CampaignScheduledSend,
  CampaignSend,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { api } from "@/lib/api";
import { deliveryPath } from "@/lib/campaign-deliveries";
import { waitingSchedule } from "@/lib/campaign-schedule";
import type { ServerStateKey } from "@/lib/server-state";

export const RECIPIENT_PAGE_SIZE = 50;

export const sendKey = (deliveryId: number): ServerStateKey => ["campaigns", "send", deliveryId];
export const recipientsKey = (deliveryId: number, ...page: number[]): ServerStateKey => [
  "campaigns",
  "recipients",
  deliveryId,
  ...page,
];

const schedulesPath = (delivery: CampaignDelivery) => `${deliveryPath(delivery)}/scheduled-sends`;

export const sendsApi = {
  recipients: (delivery: CampaignDelivery, offset: number, signal: AbortSignal) =>
    api.get<CampaignRecipientPage>(`${deliveryPath(delivery)}/recipients`, {
      signal,
      query: { limit: RECIPIENT_PAGE_SIZE, offset },
    }),
  start: (delivery: CampaignDelivery, recipients: number) =>
    api.post<CampaignSend>(`${deliveryPath(delivery)}/send`, {
      revision: delivery.revision,
      recipients,
    }),
  get: (delivery: CampaignDelivery, signal: AbortSignal) =>
    api.get<CampaignSend>(`${deliveryPath(delivery)}/send`, { signal }),
  stop: (delivery: CampaignDelivery) =>
    api.post<CampaignSend>(`${deliveryPath(delivery)}/send/stop`),
  /** Moves the one that waits, if there is one. */
  schedule: (delivery: CampaignDelivery, recipients: number, schedule: CampaignSchedule) => {
    const waiting = waitingSchedule(delivery);
    return waiting
      ? api.post<CampaignScheduledSend>(`${schedulesPath(delivery)}/${waiting.id}/reschedule`, {
          recipients,
          schedule,
        })
      : api.post<CampaignScheduledSend>(schedulesPath(delivery), {
          revision: delivery.revision,
          recipients,
          schedule,
        });
  },
  unschedule: (delivery: CampaignDelivery, { id }: CampaignScheduledSend) =>
    api.post<CampaignScheduledSend>(`${schedulesPath(delivery)}/${id}/cancel`),
  test: (delivery: CampaignDelivery, to: readonly string[], languages: readonly Language[]) =>
    api.post<CampaignEmailTest>(`${deliveryPath(delivery)}/email-test`, { to, languages }),
};

/** Spaces, commas, semicolons or lines between them, as they come from a paste. */
export const addressesIn = (written: string): string[] => [
  ...new Set(written.split(/[\s,;]+/).filter(Boolean)),
];
