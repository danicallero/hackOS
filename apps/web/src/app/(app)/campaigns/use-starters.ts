import type { CampaignStarter } from "@hackos/shared/campaigns";
import { useServerResource } from "@/hooks/use-server-resource";
import { campaignsApi, startersKey } from "@/lib/campaigns";
import type { MessageKey } from "@/lib/i18n";

export const STARTER_NAME: Record<CampaignStarter, MessageKey> = {
  new_year: "campaignStarter_new_year",
};

/** The ones the edition has not used yet: once used, each is one more of its templates. */
export function useStarters(enabled: boolean) {
  const { data, error, reload } = useServerResource(
    startersKey,
    (signal) => campaignsApi.starters(signal),
    { enabled },
  );
  const left = data?.items.filter(({ campaignId }) => campaignId === null) ?? [];
  return { left: left.map(({ starter }) => starter), error, reload };
}
