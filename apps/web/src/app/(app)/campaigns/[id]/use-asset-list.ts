"use client";

import {
  CAMPAIGN_ASSET_KINDS,
  CAMPAIGN_ASSET_ORIGINS,
  CAMPAIGN_STATUSES,
  type CampaignRenderChange,
} from "@hackos/shared/campaigns";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ImageIcon } from "@phosphor-icons/react/dist/csr/Image";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useState } from "react";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { useListSearch } from "@/hooks/use-list-search";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import {
  CAMPAIGN_ASSET_PAGE_SIZE,
  type CampaignAssetFilters,
  campaignAssetsApi,
  campaignAssetsKey,
} from "@/lib/campaign-assets";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useEventSource } from "@/lib/use-event-source";

type Chosen = Omit<CampaignAssetFilters, "q">;

const DEFAULTS: Chosen = { status: "active", kind: "all", origin: "all" };

const LABELS = {
  all: "campaignFileAll",
  active: "campaignFileActive",
  archived: "campaignFileArchived",
  image: "campaignFileImage",
  video: "campaignFileVideo",
  uploaded: "campaignFileUploaded",
  generated: "campaignFileGenerated",
} as const satisfies Record<Chosen[keyof Chosen], MessageKey>;

const FILTERS = [
  { id: "status", label: "statusColumn", icon: ArchiveIcon, values: CAMPAIGN_STATUSES },
  { id: "kind", label: "colType", icon: ImageIcon, values: CAMPAIGN_ASSET_KINDS },
  {
    id: "origin",
    label: "campaignFileOrigin",
    icon: UploadSimpleIcon,
    values: CAMPAIGN_ASSET_ORIGINS,
  },
] as const;

/** One page of a campaign's files, with its search and filters. */
export function useAssetList(campaignId: number, revision: number) {
  const { t } = useLocale();
  const search = useListSearch();
  const [chosen, setChosen] = usePersistedState(`campaign-${campaignId}-files`, DEFAULTS);
  const filters = { ...chosen, q: search.query };
  const shown = JSON.stringify(filters);
  const [page, setPage] = useState({ of: shown, offset: 0 });
  // Another search or filter starts from its first page.
  const offset = page.of === shown ? page.offset : 0;
  const setOffset = (next: number) => setPage({ of: shown, offset: next });

  const resource = usePagedResource(
    campaignAssetsKey(campaignId, filters, offset, revision),
    (signal) => campaignAssetsApi.list(campaignId, filters, offset, signal),
  );
  const total = resource.data?.total ?? 0;
  // Deleting the only file of the last page leaves that page empty.
  const pages = Math.ceil(total / CAMPAIGN_ASSET_PAGE_SIZE);
  const lastOffset = Math.max(0, pages - 1) * CAMPAIGN_ASSET_PAGE_SIZE;
  if (resource.data && offset > lastOffset) setOffset(lastOffset);

  useEventSource(REALTIME_SCOPES.CAMPAIGNS, {
    events: [EVENTS.CAMPAIGN_RENDER_CHANGED],
    onEvent: ({ data }) => {
      const change = data as CampaignRenderChange;
      const made = change.renders.some(({ assetId }) => assetId !== null);
      if (made && change.campaignId === campaignId) resource.refresh();
    },
  });

  return {
    ...resource,
    total,
    offset,
    setOffset,
    search,
    filtered: search.query !== "" || JSON.stringify(chosen) !== JSON.stringify(DEFAULTS),
    clear: () => {
      search.setValue("");
      setChosen(DEFAULTS);
    },
    filters: FILTERS.map(
      ({ id, label, icon, values }): FilterDefinition => ({
        id,
        label: t(label),
        icon,
        type: "single",
        value: chosen[id],
        resetValue: DEFAULTS[id],
        options: ["all" as const, ...values].map((value) => ({ value, label: t(LABELS[value]) })),
        onChange: (value) => setChosen((current) => ({ ...current, [id]: value })),
      }),
    ),
  };
}
