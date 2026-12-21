"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useMemo, useState } from "react";
import { type Column, DataTable, ROW_META, type SortKey } from "@/components/common/data-table";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { RangePager } from "@/components/common/range-pager";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRoles } from "@/hooks/use-roles";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import {
  INVITATIONS_PAGE_SIZE,
  type InvitationEntry,
  type InvitationPage,
  type InvitationStatus,
  type InvitationStatusFilter,
  invitationsKey,
  lastPageOffset,
  listInvitations,
} from "@/lib/invitations";
import { toast } from "@/lib/toast";
import { InviteUserDialog } from "./invite-dialog";

type Record = InvitationEntry;

const SEARCH_DEBOUNCE_MS = 300;

const STATUS_TONE = {
  active: "success",
  expired: "warning",
  used: "neutral",
  withdrawn: "neutral",
  exhausted: "warning",
} as const;

const STATUS_LABEL_KEY = {
  active: "linkStatusActive",
  expired: "linkStatusExpired",
  used: "inviteStatusUsed",
  withdrawn: "linkStatusWithdrawn",
  exhausted: "linkStatusExhausted",
} as const;

const labelOf = (row: Record) => row.email ?? row.url ?? "";
const rowKey = (row: Record) => `${row.source}:${row.id}`;

function statusLabel(status: InvitationStatus, t: Translate): string {
  return t(STATUS_LABEL_KEY[status]);
}

/** The persistent invitation workspace (#777): one composer, one list, one inspector. */
export function InvitationsScreen({
  sponsorOnly = false,
  nav,
}: {
  sponsorOnly?: boolean;
  nav?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const isMobile = useIsMobile();
  const copy = useCopyToClipboard();
  const { roles, error: rolesError, reload: reloadRoles } = useRoles({ enabled: !sponsorOnly });
  const [statusFilter, setStatusFilter] = useState<InvitationStatusFilter>("active");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Record | null>(null);
  const [expiring, setExpiring] = useState(false);
  // Withdrawing cannot be undone, so it asks first, inside the panel rather than over it.
  const [confirmingExpire, setConfirmingExpire] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const q = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const [trackedQuery, setTrackedQuery] = useState(q);
  if (trackedQuery !== q) {
    setTrackedQuery(q);
    setOffset(0);
  }

  const {
    data: page,
    error,
    loading,
    reload,
  } = useServerResource(invitationsKey({ status: statusFilter, q, sort, offset }), (signal) =>
    listInvitations({ status: statusFilter, q, sort, offset }, signal),
  );
  // Counts keep showing while the next page loads, so they do not flicker per keystroke.
  const [settled, setSettled] = useState<InvitationPage | null>(null);
  if (page && page !== settled) setSettled(page);
  const shown = page ?? settled;
  const total = shown?.total ?? 0;
  if (page && page.items.length === 0 && page.total > 0 && offset > 0) {
    setOffset(lastPageOffset(page.total, INVITATIONS_PAGE_SIZE));
  }

  const loadFailure = error
    ? apiErrorText(error, t, t("couldNotLoadInvitations"))
    : rolesError
      ? apiErrorText(rolesError, t, t("couldNotLoadRoles"))
      : null;
  const retryLoad = () => {
    reload();
    if (!sponsorOnly) reloadRoles();
  };

  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], reload);
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], reload);

  const roleNames = useMemo(
    () => new Map(roles.map((role) => [role.id, role.name] as const)),
    [roles],
  );
  const changeSort = (next: SortKey[]) => {
    setSort(next.slice(-1));
    setOffset(0);
  };
  const counts = shown?.counts;
  const roleNamesOf = (row: Record) =>
    row.roleIds.map((roleId) => roleNames.get(roleId) ?? `#${roleId}`).join(", ");
  const grantsOf = (row: Record) => row.applicationName ?? row.enterpriseName ?? roleNamesOf(row);
  // A link has no recipient: it is known by what it grants.
  const recipientOf = (row: Record) =>
    row.source === "email" ? labelOf(row) : grantsOf(row) || t("inviteLink");
  const usesOf = (row: Record) =>
    row.maxRedeems === null
      ? t("redeemedUnlimitedLabel", { used: row.redeemedCount })
      : t("redeemedCountLabel", { used: row.redeemedCount, maximum: row.maxRedeems });
  const expiryOf = (row: Record) =>
    row.expiresAt ? formatEventDate(row.expiresAt, language, "dateTime") : t("linkNeverExpires");

  const columns: Column<Record>[] = [
    {
      id: "recipient",
      header: t("recipient"),
      sortable: true,
      cell: (row) =>
        row.source === "email" ? (
          <span className="block truncate font-medium">{labelOf(row)}</span>
        ) : (
          <div className="min-w-0">
            <span className="block truncate font-medium">{recipientOf(row)}</span>
            <span {...ROW_META}>{t("inviteLink")}</span>
          </div>
        ),
    },
    {
      id: "grants",
      header: t("rolesTitle"),
      width: "w-[22%]",
      className: "whitespace-normal",
      attribute: grantsOf,
      cell: grantsOf,
    },
    {
      id: "status",
      header: t("inviteStatus"),
      sortable: true,
      width: "w-28",
      cell: (row) => (
        <StatusBadge tone={STATUS_TONE[row.status]}>{statusLabel(row.status, t)}</StatusBadge>
      ),
    },
    {
      id: "uses",
      header: t("redemptionsLabel"),
      width: "w-32",
      className: "tabular-nums @max-5xl:hidden",
      headerClassName: "@max-5xl:hidden",
      cell: (row) => row.source !== "email" && usesOf(row),
    },
    {
      id: "expires",
      header: t("colExpires"),
      sortable: true,
      width: "w-40",
      className: "tabular-nums",
      cell: expiryOf,
    },
    {
      id: "created",
      header: t("created"),
      sortable: true,
      width: "w-40",
      className: "tabular-nums @max-5xl:hidden",
      headerClassName: "@max-5xl:hidden",
      cell: (row) => formatEventDate(row.createdAt, language, "dateTime"),
    },
  ];

  async function expire() {
    if (!selected) return;
    setExpiring(true);
    try {
      if (selected.source === "email") await api.post(`/api/invites/${selected.id}/expire`);
      else if (selected.source === "user-link")
        await api.post(`/api/invites/user-links/${selected.id}/withdraw`);
      else await api.post(`/api/invites/enterprise-links/${selected.id}/withdraw`);
      setSelected(null);
      setConfirmingExpire(null);
      reload();
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotWithdrawLink")), t("toastWithdrawInvite"));
    } finally {
      setExpiring(false);
    }
  }

  async function resend() {
    if (selected?.source !== "email") return;
    setResending(true);
    try {
      await api.post(`/api/invites/${selected.id}/resend`);
      toast.success(t("inviteResent"), { compactTitle: t("toastSendInvite") });
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotInviteAction")), t("toastSendInvite"));
    } finally {
      setResending(false);
    }
  }

  const inviteDialog = <InviteUserDialog onChanged={reload} sponsorOnly={sponsorOnly} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("workspacePeople")}
        nav={nav}
        mobileAction={isMobile && inviteDialog}
        primaryAction={!isMobile && inviteDialog}
      />
      <ListToolbar
        search={{
          id: "invitation-search",
          label: t("searchByEmailType"),
          placeholder: t("searchByEmailType"),
          value: search,
          onValueChange: setSearch,
        }}
        filters={[
          {
            id: "status",
            label: t("statusColumn"),
            icon: ChecksIcon,
            type: "single",
            value: statusFilter,
            resetValue: "all",
            onChange: (value) => {
              setStatusFilter(value as InvitationStatusFilter);
              setOffset(0);
              setSelected(null);
            },
            options: [
              {
                value: "active",
                label: t("linkStatusActive"),
                tone: STATUS_TONE.active,
                count: counts?.active,
              },
              {
                value: "expired",
                label: t("linkStatusExpired"),
                tone: STATUS_TONE.expired,
                count: counts?.expired,
              },
              {
                value: "used",
                label: t("inviteStatusUsed"),
                tone: STATUS_TONE.used,
                count: counts?.used,
              },
              {
                value: "withdrawn",
                label: t("linkStatusWithdrawn"),
                tone: STATUS_TONE.withdrawn,
                count: counts?.withdrawn,
              },
              {
                value: "exhausted",
                label: t("linkStatusExhausted"),
                tone: STATUS_TONE.exhausted,
                count: counts?.exhausted,
              },
              { value: "all", label: t("allStatuses"), count: counts?.all },
            ],
          },
        ]}
      />
      <DataTable
        hideConstantColumns
        tableClassName="min-w-[48rem]"
        columns={columns}
        renderMobileRow={(row) => (
          <MobileLinkRow
            title={recipientOf(row)}
            onOpen={() => setSelected(row)}
            control={
              row.url && (
                <IconButton
                  variant="ghost"
                  label={t("copyInviteLink")}
                  onClick={() => void copy(row.url as string)}
                >
                  <CopyIcon aria-hidden="true" />
                </IconButton>
              )
            }
          >
            {grantsOf(row) && <span className="w-full">{grantsOf(row)}</span>}
            <StatusBadge tone={STATUS_TONE[row.status]}>{statusLabel(row.status, t)}</StatusBadge>
            {row.source !== "email" && <span className="tabular-nums">{usesOf(row)}</span>}
            <span className="tabular-nums">
              {row.expiresAt ? `${t("colExpires")}: ${expiryOf(row)}` : expiryOf(row)}
            </span>
          </MobileLinkRow>
        )}
        rowName={recipientOf}
        rowActions={(row) =>
          row.url
            ? [
                {
                  id: "copy",
                  label: t("copyInviteLink"),
                  icon: <CopyIcon aria-hidden="true" />,
                  inline: true,
                  onSelect: () => void copy(row.url as string),
                },
              ]
            : []
        }
        data={shown?.items ?? []}
        sort={sort}
        onSortChange={changeSort}
        getRowId={rowKey}
        onRowClick={setSelected}
        skeletonMeta
        loading={loading && shown === null}
        error={loadFailure ? { message: loadFailure, onRetry: retryLoad } : undefined}
        empty={{ title: t("noActiveInvitations"), art: "envelope" }}
      />
      <RangePager
        offset={offset}
        pageSize={INVITATIONS_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
      <SidePanelEditor
        open={selected !== null}
        onOpenChange={(open) => {
          if (open || expiring) return;
          setSelected(null);
          setConfirmingExpire(null);
        }}
        icon={selected?.source === "email" ? EnvelopeSimpleIcon : LinkIcon}
        title={selected?.source === "email" ? labelOf(selected) : t("inviteLink")}
        className="w-[min(40rem,calc(100vw-1rem))] sm:w-[min(40rem,calc(100vw-2rem))]"
        footer={
          selected && confirmingExpire === rowKey(selected) ? (
            <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1 basis-60 text-sm" role="alert">
                <p className="font-medium">{t("withdrawLinkTitle")}</p>
                <p className="text-muted-foreground text-pretty">{t("withdrawLinkDesc")}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  autoFocus
                  disabled={expiring}
                  onClick={() => setConfirmingExpire(null)}
                >
                  {t("cancel")}
                </Button>
                <Button variant="destructive" loading={expiring} onClick={() => void expire()}>
                  {t("expire")}
                </Button>
              </div>
            </div>
          ) : selected ? (
            <div className="flex flex-wrap gap-2">
              {selected.source === "email" && selected.status === "active" && selected.token && (
                <Button
                  variant="outline"
                  onClick={() =>
                    void copy(`${window.location.origin}/claim-account?token=${selected.token}`)
                  }
                >
                  <CopyIcon className="size-4" aria-hidden="true" /> {t("copyInviteLink")}
                </Button>
              )}
              {selected.source === "email" && selected.status === "active" && (
                <Button
                  variant="outline"
                  disabled={resending}
                  onClick={() => void resend()}
                  loading={resending}
                >
                  {t("resendEmail")}
                </Button>
              )}
              {selected.status === "active" && (
                <Button variant="destructive" onClick={() => setConfirmingExpire(rowKey(selected))}>
                  <ProhibitIcon className="size-4" aria-hidden="true" /> {t("expire")}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-6">
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">{t("colType")}</dt>
                <dd>{selected.source === "email" ? t("email") : t("link")}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("inviteStatus")}</dt>
                <dd className="mt-1">
                  <StatusBadge tone={STATUS_TONE[selected.status]}>
                    {statusLabel(selected.status, t)}
                  </StatusBadge>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("rolesTitle")}</dt>
                <dd className="mt-1">
                  {selected.roleIds.length ? (
                    <span className="wrap-anywhere">{roleNamesOf(selected)}</span>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              {selected.enterpriseName && (
                <div>
                  <dt className="text-muted-foreground">{t("enterpriseLabel")}</dt>
                  <dd>{selected.enterpriseName}</dd>
                  <p className="mt-1 text-muted-foreground text-xs">{t("sponsorRoleAutomatic")}</p>
                </div>
              )}
            </dl>
            <section className="space-y-4">
              <h2 className="type-section-title">{t("created")}</h2>
              <ol className="space-y-0 text-sm">
                {selected.expiresAt && (
                  <li className="relative border-l pb-5 pl-5 before:absolute before:-left-1.25 before:top-1 before:size-2 before:rounded-full before:bg-muted-foreground">
                    <p className="font-medium">
                      {new Date(selected.expiresAt) <= new Date()
                        ? t("linkStatusExpired")
                        : t("colExpires")}
                    </p>
                    <time className="text-muted-foreground text-xs">
                      {formatEventDate(selected.expiresAt, language, "dateTime")}
                    </time>
                  </li>
                )}
                {selected.usedAt && (
                  <li className="relative border-l pb-5 pl-5 before:absolute before:-left-1.25 before:top-1 before:size-2 before:rounded-full before:bg-muted-foreground">
                    <p className="font-medium">
                      {selected.usedByName ?? selected.usedByEmail ?? t("inviteStatusUsed")}
                    </p>
                    {selected.usedByName && selected.usedByEmail && (
                      <p className="text-muted-foreground text-xs">{selected.usedByEmail}</p>
                    )}
                    <time className="text-muted-foreground text-xs">
                      {formatEventDate(selected.usedAt, language, "dateTime")}
                    </time>
                  </li>
                )}
                {[...selected.redemptions]
                  .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt))
                  .map((redemption) => (
                    <li
                      key={`${redemption.email}:${redemption.redeemedAt}`}
                      className="relative border-l pb-5 pl-5 before:absolute before:-left-1.25 before:top-1 before:size-2 before:rounded-full before:bg-muted-foreground"
                    >
                      <p className="font-medium">{redemption.name ?? redemption.email}</p>
                      <p className="text-muted-foreground text-xs">{redemption.email}</p>
                      <time className="text-muted-foreground text-xs">
                        {formatEventDate(redemption.redeemedAt, language, "dateTime")}
                        {redemption.redeemedIp ? `, ${redemption.redeemedIp}` : ""}
                        {redemption.redeemedUserAgent ? `, ${redemption.redeemedUserAgent}` : ""}
                      </time>
                    </li>
                  ))}
                <li className="relative pl-5 before:absolute before:-left-1.25 before:top-1 before:size-2 before:rounded-full before:bg-foreground">
                  <p className="font-medium">
                    {selected.createdByName
                      ? `${selected.createdByName}, ${selected.source === "email" ? t("invitationSent") : t("inviteLinkCreated")}`
                      : selected.source === "email"
                        ? t("invitationSent")
                        : t("inviteLinkCreated")}
                  </p>
                  <time className="text-muted-foreground text-xs">
                    {formatEventDate(selected.createdAt, language, "dateTime")}
                  </time>
                </li>
              </ol>
            </section>
          </div>
        )}
      </SidePanelEditor>
    </div>
  );
}
