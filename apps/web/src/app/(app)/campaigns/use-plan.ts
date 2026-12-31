"use client";

import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { dayToUtc } from "@/lib/typed-date";

interface Move {
  item: CampaignOutgoing;
  day: string | null;
}

/** Shows each move at once, until the lists read again already have it. */
export function usePlan(reload: () => Promise<unknown>) {
  const { t, language } = useLocale();
  const [moved, setMoved] = useState<ReadonlyMap<number, Move>>(new Map());

  async function plan(
    item: CampaignOutgoing,
    day: string | null,
    from: string | null,
    undoable = true,
  ): Promise<void> {
    const move = { item, day };
    setMoved((current) => new Map(current).set(item.id, move));
    try {
      storeDelivery(await deliveriesApi.plan(item, day));
      toast.success(
        day
          ? t("campaignPlannedFor", {
              date: formatEventDate(dayToUtc(day), language, "dateLong", "UTC"),
            })
          : t("campaignUnplanned"),
        {
          compactTitle: t("campaignPlannedOn"),
          ...(undoable && { undo: () => void plan(item, from, day, false) }),
        },
      );
    } catch (error) {
      toast.error(apiErrorText(error, t, t("couldNotPlanCampaign")), t("campaignPlannedOn"));
    }
    await reload();
    setMoved((current) => {
      // Somebody can have moved it again meanwhile.
      if (current.get(item.id) !== move) return current;
      const rest = new Map(current);
      rest.delete(item.id);
      return rest;
    });
  }

  return { moved, plan };
}
