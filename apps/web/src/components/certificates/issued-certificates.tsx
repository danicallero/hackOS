"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useState } from "react";
import { type Column, DataTable, type SortKey } from "@/components/common/data-table";
import { EDITABLE_ROW_ACTIONS_WIDTH } from "@/components/common/editable-row-actions";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileRow } from "@/components/common/mobile-row";
import { Modal } from "@/components/common/modal";
import { RangePager } from "@/components/common/range-pager";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useHeldList } from "@/hooks/use-held-list";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type Certificate,
  certificatesApi,
  certificateTypesApi,
  type IssuedQuery,
} from "@/lib/certificates";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { IssueCertificatePanel } from "./issue-certificate-panel";

const PAGE_SIZE = 15;
const SEARCH_DEBOUNCE_MS = 300;

/** #1083: guest documents stay manageable after the issuance dialog closes. */
export function IssuedCertificates({
  header,
}: {
  header: (create: React.ReactNode) => React.ReactNode;
}) {
  const { t, language } = useLocale();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<IssuedQuery["status"]>("all");
  const [scope, setScope] = useState("all");
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const q = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const filterKey = JSON.stringify([q, status, scope, sort]);
  const [trackedFilters, setTrackedFilters] = useState(filterKey);
  if (trackedFilters !== filterKey) {
    setTrackedFilters(filterKey);
    setOffset(0);
  }
  const issued = usePagedResource(
    ["issued-certificates", q, status, scope, sort, offset],
    (signal) =>
      certificateTypesApi.issued(
        { q, status, guestsOnly: scope === "guests", sort, limit: PAGE_SIZE, offset },
        signal,
      ),
  );
  // H55: a revoked certificate stays in a "valid" list until the filters change.
  const held = useHeldList(issued.data?.items ?? [], (c) => c.id, {
    scope: JSON.stringify([filterKey, offset]),
  });
  const [pending, setPending] = useState(false);
  const [revoking, setRevoking] = useState<Certificate | null>(null);
  const [reason, setReason] = useState("");
  async function run(action: () => Promise<unknown>) {
    setPending(true);
    try {
      await action();
      issued.reload();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUseCertificate")), t("toastCertificate"));
    } finally {
      setPending(false);
    }
  }
  const filtering = Boolean(q) || status !== "all" || scope !== "all";
  // docs/ui-standard.md §3: a first-time empty replaces the table and its toolbar.
  const firstTimeEmpty = !filtering && !search && issued.data?.total === 0;
  const statusOf = (c: Certificate) => (
    <StatusBadge tone={c.revokedAt ? "danger" : "success"}>
      {t(c.revokedAt ? "certificateRevoked" : "certificateValid")}
    </StatusBadge>
  );
  const downloadAction = (c: Certificate): RowAction => ({
    id: "download",
    label: t("certificateDownload"),
    icon: <DownloadSimpleIcon aria-hidden="true" />,
    onSelect: () => void run(() => certificatesApi.download(c.id)),
    disabled: pending,
  });
  const menuActions = (c: Certificate): RowAction[] => [
    {
      id: "verify",
      label: t("certificateVerifyTitle"),
      icon: <ArrowSquareOutIcon aria-hidden="true" />,
      href: `/verify/${encodeURIComponent(c.code)}`,
    },
    {
      id: "revoke",
      label: t("certificateRevoke"),
      icon: <ProhibitIcon aria-hidden="true" />,
      onSelect: () => {
        setReason("");
        setRevoking(c);
      },
      destructive: true,
    },
  ];
  /** A revoked certificate is only a record: nothing left to download, verify or revoke. */
  const rowControls = (c: Certificate) =>
    !c.revokedAt && (
      <RowActions
        actions={[downloadAction(c), ...menuActions(c)]}
        menuLabel={t("rowActionsAria", { name: c.recipientName })}
      />
    );
  const columns: Column<Certificate>[] = [
    {
      id: "recipient",
      header: t("certificateRecipientName"),
      className: "font-medium",
      cell: (c) => c.recipientName,
      sortable: true,
    },
    {
      id: "type",
      header: t("certificateType"),
      cell: (c) => (
        <div>
          <p>{c.typeName}</p>
          {c.activityName && <p className="text-muted-foreground text-xs">{c.activityName}</p>}
        </div>
      ),
    },
    {
      id: "code",
      header: t("certificateCodeLabel"),
      cell: (c) => <span className="font-mono text-xs">{c.code}</span>,
    },
    {
      id: "issued",
      header: t("certificateIssuedDate"),
      cell: (c) => formatEventDate(c.issuedAt, language, "date"),
      sortable: true,
    },
    {
      id: "status",
      header: t("statusColumn"),
      cell: statusOf,
    },
  ];
  return (
    <>
      {header(<IssueCertificatePanel variant="default" onIssued={issued.reload} />)}
      {!firstTimeEmpty && (
        <ListToolbar
          search={{
            id: "issued-certificate-search",
            label: t("certificateSearchIssued"),
            value: search,
            onValueChange: setSearch,
          }}
          filters={[
            {
              id: "recipients",
              label: t("certificateRecipients"),
              icon: UsersIcon,
              type: "single",
              value: scope,
              resetValue: "all",
              onChange: setScope,
              options: [
                { value: "all", label: t("certificateAllRecipients") },
                { value: "guests", label: t("certificateGuestRecipients") },
              ],
            },
            {
              id: "status",
              label: t("statusColumn"),
              icon: SealCheckIcon,
              type: "single",
              value: status,
              resetValue: "all",
              onChange: (value) => setStatus(value as IssuedQuery["status"]),
              options: [
                { value: "all", label: t("certificateAllStatuses") },
                { value: "valid", label: t("certificateValid") },
                { value: "revoked", label: t("certificateRevoked") },
              ],
            },
          ]}
        />
      )}
      <DataTable
        grid="issued-certificate"
        columns={columns}
        data={held.items}
        getRowId={(c) => String(c.id)}
        loading={issued.initialLoading}
        empty={{ title: t("certificatesNone"), art: "diploma" }}
        filteredEmpty={{
          active: filtering,
          onClear: () => {
            setSearch("");
            setStatus("all");
            setScope("all");
          },
        }}
        sort={sort}
        onSortChange={setSort}
        error={
          issued.error
            ? {
                title: t("couldNotLoadCertificates"),
                cause: issued.error,
                onRetry: issued.reload,
              }
            : undefined
        }
        rowControl={{ width: EDITABLE_ROW_ACTIONS_WIDTH, cell: rowControls }}
        renderMobileRow={(c) => (
          <MobileRow
            title={c.recipientName}
            name={c.recipientName}
            control={!c.revokedAt && <RowActions actions={[downloadAction(c)]} />}
            actions={c.revokedAt ? [] : menuActions(c)}
          >
            <span>{c.typeName}</span>
            {c.activityName && <span>{c.activityName}</span>}
            <span className="tabular-nums">{formatEventDate(c.issuedAt, language, "date")}</span>
            {statusOf(c)}
            <span className="w-full font-mono">{c.code}</span>
          </MobileRow>
        )}
      />
      <RangePager
        offset={offset}
        pageSize={PAGE_SIZE}
        total={issued.data?.total ?? 0}
        onOffsetChange={setOffset}
      />
      <Modal
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={t("certificateRevokeTitle")}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setRevoking(null)}>
              {t("cancel")}
            </Button>
            <SubmitButton
              pending={pending}
              disabled={!reason.trim()}
              onClick={() => {
                const target = revoking;
                if (!target) return;
                void run(async () => {
                  held.hold(target);
                  await certificatesApi.revoke(target.id, reason.trim());
                  held.hold({ ...target, revokedAt: new Date().toISOString() });
                  setRevoking(null);
                });
              }}
            >
              {t("certificateRevoke")}
            </SubmitButton>
          </>
        }
      >
        <Label htmlFor="issued-revoke-reason">{t("reasonLabel")}</Label>
        <Input
          id="issued-revoke-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          disabled={pending}
        />
      </Modal>
    </>
  );
}
