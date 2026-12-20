"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { useEffect } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import type { SheetScope } from "@/components/common/sponsor-sheet/scope";
import { PendingList } from "@/components/logistics/pending-list";
import {
  type Member,
  memberName,
  type RsvpCompany,
  RsvpMatrix,
} from "@/components/logistics/rsvp-matrix";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";

async function loadCompanies(scope: SheetScope, signal?: AbortSignal): Promise<RsvpCompany[]> {
  if (scope === "all")
    return (
      await api.get<{ enterprises: RsvpCompany[] }>("/api/logistics/rsvps/enterprises", { signal })
    ).enterprises;
  const many = scope.companies.length > 1;
  return Promise.all(
    scope.companies.map(async (company) => {
      const { members } = await api.get<{ members: Member[] }>(
        `/api/enterprises/${company.id}/rsvps`,
        { signal },
      );
      return { id: company.id, name: many ? company.name : null, members };
    }),
  );
}

/**
 * Members by activity, read-only: the person's companies, each under its name
 * when there are several, or everybody's for the organisation (H43, H44, H55).
 */
export function RsvpTab({ scope, companyId }: { scope: SheetScope; companyId?: number }) {
  const all = scope === "all";
  const { data, error, refetch } = useLiveQuery(
    (signal) => loadCompanies(scope, signal),
    domainScope(all ? SSE_TOPICS.LOGISTICS : SSE_TOPICS.SPONSORS),
    [all ? EVENTS.LOGISTICS_RSVP_UPDATED : EVENTS.DOMAIN_CHANGED],
    {
      resourceKey: [
        "enterprise",
        all ? "all" : scope.companies.map((company) => company.id),
        "rsvps",
      ],
    },
  );

  if (!data)
    return (
      <PendingList error={error} fallback="couldNotLoadRsvps" onRetry={() => void refetch()} />
    );
  return all || scope.companies.length > 1 ? (
    <FilteredMatrix companies={data} companyId={companyId} />
  ) : (
    <RsvpMatrix companies={data} />
  );
}

export function FilteredMatrix({
  companies,
  companyId,
}: {
  companies: RsvpCompany[];
  companyId?: number;
}) {
  const { t } = useLocale();
  const [query, setQuery] = usePersistedState("rsvp-list:q", "");
  const [selected, setSelected] = usePersistedState<string[]>("rsvp-list:company", []);
  useEffect(() => {
    if (companyId !== undefined) setSelected([String(companyId)]);
  }, [companyId, setSelected]);

  const needle = normalizeSearchText(query.trim());
  const shown = companies
    .filter((company) => selected.length === 0 || selected.includes(String(company.id)))
    .map((company) => ({
      ...company,
      members: company.members.filter((member) =>
        normalizeSearchText(`${memberName(member)} ${company.name}`).includes(needle),
      ),
    }))
    .filter((company) => company.members.length > 0);
  const filtered = Boolean(needle) || selected.length > 0;

  return (
    <div className="space-y-4">
      <ListToolbar
        search={{
          id: "rsvp-search",
          label: t("sponsorRsvpSearch"),
          value: query,
          onValueChange: setQuery,
        }}
        filters={[
          {
            id: "company",
            label: t("colEnterprise"),
            icon: BuildingsIcon,
            type: "multiple",
            value: selected,
            onChange: setSelected,
            options: companies.map((company) => ({
              value: String(company.id),
              label: company.name ?? "",
              count: company.members.length,
            })),
          },
        ]}
      />
      {shown.length === 0 && filtered ? (
        <EmptyState
          art="filters"
          title={t("noFilteredResults")}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("");
                setSelected([]);
              }}
            >
              {t("clearFilters")}
            </Button>
          }
        />
      ) : (
        <RsvpMatrix companies={shown} />
      )}
    </div>
  );
}
