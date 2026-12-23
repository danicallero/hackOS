"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { VisibilityBadge } from "@/components/common/publication-status";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { SponsorPageSettings } from "@/components/forms/sponsor-page-settings";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Challenge, textForDisplay, textForSearch } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { challengesResource, enterprisesResource, fetchListResource } from "@/lib/list-resources";
import type { SponsorPage } from "@/lib/sponsor-page";
import { toast } from "@/lib/toast";

type Company = { id: number; name: string };

/** H44, H71 */
export function StaffChallengeList({
  companyId,
  canCreate,
  canManagePortal,
}: {
  companyId?: number;
  canCreate: boolean;
  canManagePortal: boolean;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const _isMobile = useIsMobile();
  const resource = challengesResource(true);
  const { data, error, loading, stale, staleError, refetch } = useLiveQuery(
    (signal) => fetchListResource<{ challenges: Challenge[] }>(resource, signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: resource.key },
  );
  const enterprises = useServerResource(enterprisesResource.key, (signal) =>
    fetchListResource<{ enterprises: Company[] }>(enterprisesResource, signal),
  );
  const portal = useServerResource(
    ["sponsor-pages", "challenges"],
    (signal) => api.get<SponsorPage>("/api/sponsor-pages/challenges", { signal }),
    { enabled: canManagePortal },
  );
  const [query, setQuery] = useState("");
  const [companies, setCompanies] = useState<string[]>(companyId ? [String(companyId)] : []);
  const [creating, setCreating] = useState(false);

  const challenges = useMemo(() => data?.challenges ?? [], [data]);
  const title = (row: Challenge) => textForDisplay(row.title_i18n ?? row.title, language);
  const shown = useMemo(() => {
    const needle = textForSearch(query.trim());
    return challenges.filter(
      (row) =>
        (companies.length === 0 || companies.includes(String(row.enterprise_id))) &&
        (!needle ||
          textForSearch(
            `${textForDisplay(row.title_i18n ?? row.title, language)} ${row.enterprise_name ?? ""}`,
          ).includes(needle)),
    );
  }, [challenges, companies, query, language]);
  const companyOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const company of enterprises.data?.enterprises ?? []) byId.set(company.id, company.name);
    return [...byId]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [enterprises.data]);

  const href = (row: Challenge) => `/challenges/${row.id}`;
  const description = (row: Challenge) => textForDisplay(row.description, language);
  const columns: Column<Challenge>[] = [
    {
      id: "title",
      header: t("challenges"),
      sortValue: (row) => title(row).toLowerCase(),
      cell: (row) => (
        <span className="block min-w-0">
          <span className="block truncate type-row-title">{title(row)}</span>
          {description(row) && <span {...ROW_META}>{description(row)}</span>}
        </span>
      ),
    },
    {
      id: "company",
      header: t("colEnterprise"),
      width: "w-56",
      sortValue: (row) => (row.enterprise_name ?? "").toLowerCase(),
      attribute: (row) => row.enterprise_id,
      cell: (row) => row.enterprise_name && <span className="truncate">{row.enterprise_name}</span>,
    },
    {
      id: "visibility",
      header: t("statusColumn"),
      width: "w-44",
      cell: (row) => (
        <VisibilityBadge visibility={row.visibility} availableFrom={row.available_from} />
      ),
    },
  ];

  const create = canCreate && (
    <Button onClick={() => setCreating(true)}>
      <PlusIcon aria-hidden="true" />
      {t("createChallenge")}
    </Button>
  );
  const filtered = query.trim().length > 0 || companies.length > 0;

  const settings = portal.data && (
    <SponsorPageSettings
      page="challenges"
      settings={portal.data}
      canManage={canManagePortal}
      onChange={() => void portal.reload()}
    />
  );
  return (
    <>
      <PageHeader title={t("challenges")} primaryAction={create} secondaryActions={settings} />
      {stale && <StaleDataNotice error={staleError} onRetry={() => refetch()} />}
      <div className="space-y-4">
        <ListToolbar
          search={{
            id: "challenge-search",
            label: t("searchChallengesPlaceholder"),
            value: query,
            onValueChange: setQuery,
          }}
          filters={[
            {
              id: "company",
              label: t("colEnterprise"),
              icon: BuildingsIcon,
              type: "multiple",
              value: companies,
              onChange: (values) => setCompanies([...values]),
              options: companyOptions.map((company) => ({
                value: String(company.id),
                label: company.name,
              })),
            },
          ]}
        />
        <DataTable
          label={t("challenges")}
          columns={columns}
          data={shown}
          getRowId={(row) => String(row.id)}
          getRowHref={href}
          hideConstantColumns
          stateKey="challenges-list"
          renderMobileRow={(row) => (
            <MobileLinkRow title={title(row)} href={href(row)}>
              {row.enterprise_name && <span>{row.enterprise_name}</span>}
              <VisibilityBadge visibility={row.visibility} availableFrom={row.available_from} />
            </MobileLinkRow>
          )}
          pageSize={50}
          skeletonMeta
          loading={loading && data === null}
          error={
            error && data === null
              ? {
                  title: t("couldNotLoadChallenges"),
                  cause: error,
                  onRetry: () => refetch(),
                }
              : undefined
          }
          empty={{ title: t("noChallengesYetTitle"), art: "challenges" }}
          filteredEmpty={{
            active: filtered,
            onClear: () => {
              setQuery("");
              setCompanies([]);
            },
          }}
        />
      </div>
      {canCreate && (
        <NewChallengeModal
          open={creating}
          onOpenChange={setCreating}
          companies={companyOptions}
          onCreated={(id) => router.push(`/challenges/${id}`)}
        />
      )}
    </>
  );
}

/** H44 */
function NewChallengeModal({
  open,
  onOpenChange,
  companies,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companies: Company[];
  onCreated: (id: number) => void;
}) {
  const { t } = useLocale();
  const [company, setCompany] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [companyMissing, setCompanyMissing] = useState(false);
  const submit = async () => {
    if (!company) {
      setCompanyMissing(true);
      document.getElementById("new-challenge-company")?.focus();
      return;
    }
    setBusy(true);
    try {
      const title = name.trim();
      const created = await api.post<Challenge>("/api/challenges", {
        enterpriseId: Number(company),
        observations: "",
        ...(title && { titleI18n: { en: title, es: title, gl: title } }),
      });
      onOpenChange(false);
      setName("");
      onCreated(created.id);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("sponsorPageSaveError")), t("createChallenge"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      pending={busy}
      onOpenChange={onOpenChange}
      title={t("createChallenge")}
      size="sm"
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            {t("createChallenge")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new-challenge-company" required>
            {t("colEnterprise")}
          </Label>
          <Select
            value={company}
            onValueChange={(value) => {
              setCompany(value);
              setCompanyMissing(false);
            }}
          >
            <SelectTrigger
              id="new-challenge-company"
              aria-required
              className="w-full"
              aria-invalid={companyMissing}
              aria-describedby={companyMissing ? "new-challenge-company-error" : undefined}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {companies.map((option) => (
                <SelectItem key={option.id} value={String(option.id)}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {companyMissing && (
            <FieldError id="new-challenge-company-error">{t("companyRequired")}</FieldError>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-challenge-title">{t("titleLabel")}</Label>
          <Input
            id="new-challenge-title"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
}
