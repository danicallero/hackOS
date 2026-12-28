"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useMemo, useState } from "react";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { MoreMenu } from "@/components/common/more-menu";
import { PageHeader } from "@/components/common/page-header";
import { Property, PropertyList } from "@/components/common/property-list";
import { RangePager } from "@/components/common/range-pager";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useHeldList } from "@/hooks/use-held-list";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useRoles } from "@/hooks/use-roles";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { SortKey } from "@/lib/data-table";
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
import { useUrlTab } from "@/lib/url-tab";
import { cn } from "@/lib/utils";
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

const STATUS_FILTERS: readonly InvitationStatusFilter[] = [
  "active",
  "expired",
  "used",
  "withdrawn",
  "exhausted",
  "all",
];

const labelOf = (row: Record) => row.email ?? row.url ?? "";
const rowKey = (row: Record) => `${row.source}:${row.id}`;

function withdrawLabel(row: Record, t: Translate): string {
  return row.source === "email" ? t("withdrawInvitation") : t("withdrawLink");
}

function statusLabel(status: InvitationStatus, t: Translate): string {
  return t(STATUS_LABEL_KEY[status]);
}

/** #777: only a link that stopped working is flagged. */
function LinkStatus({ status }: { status: InvitationStatus }) {
  const { t } = useLocale();
  return status === "expired" || status === "exhausted" ? (
    <StatusBadge tone={STATUS_TONE[status]}>{statusLabel(status, t)}</StatusBadge>
  ) : (
    <span className="text-sm">{statusLabel(status, t)}</span>
  );
}

/** #777 */
export function InvitationsScreen({
  sponsorOnly = false,
  nav,
}: {
  sponsorOnly?: boolean;
  nav?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const copy = useCopyToClipboard();
  const { roles, error: rolesError, reload: reloadRoles } = useRoles({ enabled: !sponsorOnly });
  const { tab: statusFilter, setTab: setStatusFilter } = useUrlTab<InvitationStatusFilter>({
    param: "status",
    values: STATUS_FILTERS,
    defaultValue: "active",
  });
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Record | null>(null);
  const [expiring, setExpiring] = useState(false);
  // Withdrawing cannot be undone, so it asks first.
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
    refresh,
  } = useServerResource(invitationsKey({ status: statusFilter, q, sort, offset }), (signal) =>
    listInvitations({ status: statusFilter, q, sort, offset }, signal),
  );
  // Keep the last counts while the next page loads, so they do not flicker per keystroke.
  const [settled, setSettled] = useState<InvitationPage | null>(null);
  if (page && page !== settled) setSettled(page);
  const shown = page ?? settled;
  const total = shown?.total ?? 0;
  if (page && page.items.length === 0 && page.total > 0 && offset > 0) {
    setOffset(lastPageOffset(page.total, INVITATIONS_PAGE_SIZE));
  }

  const loadFailure = error
    ? { title: t("couldNotLoadInvitations"), cause: error }
    : rolesError
      ? { title: t("couldNotLoadRoles"), cause: rolesError }
      : null;
  const retryLoad = () => Promise.all([reload(), ...(sponsorOnly ? [] : [reloadRoles()])]);

  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], refresh);
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], refresh);

  const roleNames = useMemo(
    () => new Map(roles.map((role) => [role.id, role.name] as const)),
    [roles],
  );
  const changeSort = (next: SortKey[]) => {
    setSort(next.slice(-1));
    setOffset(0);
  };
  const counts = shown?.counts;
  // H5, H55: a withdrawn invitation stays where it was until the list is filtered or paged anew.
  const held = useHeldList(shown?.items ?? [], rowKey, {
    scope: JSON.stringify([statusFilter, q, sort, offset]),
    reading: selected ? rowKey(selected) : null,
  });
  const roleNamesOf = (row: Record) =>
    row.roleIds.map((roleId) => roleNames.get(roleId) ?? `#${roleId}`).join(", ");
  const grantsOf = (row: Record) => row.applicationName ?? row.enterpriseName ?? roleNamesOf(row);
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
          <span className="block truncate type-row-title">{labelOf(row)}</span>
        ) : (
          <div className="min-w-0">
            <span className="block truncate type-row-title">{recipientOf(row)}</span>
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
      cell: (row) => <LinkStatus status={row.status} />,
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
      else await api.post(`/api/invites/user-links/${selected.id}/withdraw`);
      held.hold({ ...selected, status: selected.source === "email" ? "expired" : "withdrawn" });
      setSelected(null);
      setConfirmingExpire(null);
      void reload();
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

  const canWithdrawLink = !sponsorOnly || Boolean(selected?.token);

  const inviteDialog = <InviteUserDialog onChanged={reload} sponsorOnly={sponsorOnly} />;

  return (
    <div className="space-y-(--space-within-section)">
      <PageHeader title={t("users")} nav={nav} primaryAction={inviteDialog} />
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
              setStatusFilter(value);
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
        label={t("invitationManagement")}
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
                  label={`${t("copyInviteLink")}: ${recipientOf(row)}`}
                  onClick={() => void copy(row.url as string)}
                >
                  <CopyIcon aria-hidden="true" />
                </IconButton>
              )
            }
          >
            {grantsOf(row) && <span className="w-full">{grantsOf(row)}</span>}
            <LinkStatus status={row.status} />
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
                  label: `${t("copyInviteLink")}: ${recipientOf(row)}`,
                  icon: <CopyIcon aria-hidden="true" />,
                  inline: true,
                  onSelect: () => void copy(row.url as string),
                },
              ]
            : []
        }
        data={held.items}
        sort={sort}
        onSortChange={changeSort}
        getRowId={rowKey}
        onRowClick={setSelected}
        skeletonMeta
        loading={loading && shown === null}
        error={loadFailure ? { ...loadFailure, onRetry: retryLoad } : undefined}
        empty={
          search.trim() || statusFilter !== "active"
            ? {
                title: t("noResultsLabel"),
                art: "search",
                action: (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("active");
                      setOffset(0);
                    }}
                  >
                    {t("clearFilters")}
                  </Button>
                ),
              }
            : { title: t("noActiveInvitations"), art: "envelope" }
        }
      />
      <RangePager
        offset={offset}
        pageSize={INVITATIONS_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
      <SidePanelEditor
        open={selected !== null}
        pending={expiring}
        onOpenChange={(open) => {
          if (open) return;
          setSelected(null);
          setConfirmingExpire(null);
        }}
        icon={selected?.source === "email" ? EnvelopeSimpleIcon : LinkIcon}
        title={selected?.source === "email" ? labelOf(selected) : t("inviteLink")}
        className="w-[min(40rem,calc(100vw-1rem))] sm:w-[min(40rem,calc(100vw-2rem))]"
        cancel={false}
        footer={
          selected && confirmingExpire === rowKey(selected) ? (
            <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1 basis-60 text-sm" role="alert">
                <p className="font-medium">
                  {selected.source === "email"
                    ? t("withdrawInvitationTitle")
                    : t("withdrawLinkTitle")}
                </p>
                <p className="text-muted-foreground text-pretty">
                  {selected.source === "email"
                    ? t("withdrawInvitationDesc")
                    : t("withdrawLinkDesc")}
                </p>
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
                  {withdrawLabel(selected, t)}
                </Button>
              </div>
            </div>
          ) : selected ? (
            <div className="flex flex-wrap justify-end gap-2">
              {selected.source === "email" && selected.status === "active" && (
                <MoreMenu>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setConfirmingExpire(rowKey(selected))}
                  >
                    <ProhibitIcon aria-hidden="true" />
                    {withdrawLabel(selected, t)}
                  </DropdownMenuItem>
                </MoreMenu>
              )}
              {selected.source === "email" && selected.status === "active" && selected.token && (
                <Button
                  variant="outline"
                  disabled={resending}
                  onClick={() => void resend()}
                  loading={resending}
                >
                  {t("resendEmail")}
                </Button>
              )}
              {selected.source === "email" && selected.status === "active" && selected.token && (
                <Button
                  variant="outline"
                  onClick={() =>
                    void copy(`${window.location.origin}/claim-account?token=${selected.token}`)
                  }
                >
                  <CopyIcon aria-hidden="true" />
                  {t("copyInviteLink")}
                </Button>
              )}
              {selected.source !== "email" && selected.status === "active" && canWithdrawLink && (
                <Button variant="outline" onClick={() => setConfirmingExpire(rowKey(selected))}>
                  <ProhibitIcon aria-hidden="true" />
                  {withdrawLabel(selected, t)}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-(--space-within-section)">
            <PropertyList
              title={selected.source === "email" ? labelOf(selected) : t("inviteLink")}
              fold={false}
            >
              <Property label={t("colType")}>
                {selected.source === "email" ? t("email") : t("link")}
              </Property>
              <Property label={t("inviteStatus")}>
                <LinkStatus status={selected.status} />
              </Property>
              {selected.roleIds.length > 0 && (
                <Property label={t("rolesTitle")}>{roleNamesOf(selected)}</Property>
              )}
              {selected.enterpriseName && (
                <Property label={t("enterpriseLabel")}>
                  <span className="space-y-1">
                    <span className="block">{selected.enterpriseName}</span>
                    <span className="block type-meta">{t("sponsorRoleAutomatic")}</span>
                  </span>
                </Property>
              )}
            </PropertyList>
            <section className="space-y-4">
              <h2 className="type-section-title">{t("historyTabLabel")}</h2>
              <ol className="text-sm">
                {selected.expiresAt && (
                  <TimelineEntry>
                    <p className="type-row-title">
                      {new Date(selected.expiresAt) <= new Date()
                        ? t("linkStatusExpired")
                        : t("colExpires")}
                    </p>
                    <time className="type-meta">
                      {formatEventDate(selected.expiresAt, language, "dateTime")}
                    </time>
                  </TimelineEntry>
                )}
                {selected.usedAt && (
                  <TimelineEntry>
                    <p className="type-row-title">
                      {selected.usedByName ?? selected.usedByEmail ?? t("inviteStatusUsed")}
                    </p>
                    {selected.usedByName && selected.usedByEmail && (
                      <p className="type-meta">{selected.usedByEmail}</p>
                    )}
                    <time className="type-meta">
                      {formatEventDate(selected.usedAt, language, "dateTime")}
                    </time>
                  </TimelineEntry>
                )}
                {[...selected.redemptions]
                  .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt))
                  .map((redemption) => (
                    <TimelineEntry key={`${redemption.email}:${redemption.redeemedAt}`}>
                      <p className="type-row-title">{redemption.name ?? redemption.email}</p>
                      <p className="type-meta">{redemption.email}</p>
                      <time className="type-meta">
                        {formatEventDate(redemption.redeemedAt, language, "dateTime")}
                        {redemption.redeemedIp ? `, ${redemption.redeemedIp}` : ""}
                        {redemption.redeemedUserAgent ? `, ${redemption.redeemedUserAgent}` : ""}
                      </time>
                    </TimelineEntry>
                  ))}
                <TimelineEntry last>
                  <p className="type-row-title">
                    {selected.createdByName
                      ? `${selected.createdByName}, ${selected.source === "email" ? t("invitationSent") : t("inviteLinkCreated")}`
                      : selected.source === "email"
                        ? t("invitationSent")
                        : t("inviteLinkCreated")}
                  </p>
                  <time className="type-meta">
                    {formatEventDate(selected.createdAt, language, "dateTime")}
                  </time>
                </TimelineEntry>
              </ol>
            </section>
          </div>
        )}
      </SidePanelEditor>
    </div>
  );
}

function TimelineEntry({ last = false, children }: { last?: boolean; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        "relative space-y-0.5 pl-5 before:absolute before:top-1.5 before:left-0 before:size-2 before:rounded-full",
        last
          ? "before:bg-foreground"
          : "pb-5 before:bg-muted-foreground after:absolute after:top-4 after:-bottom-1 after:left-1 after:w-px after:-translate-x-1/2 after:bg-border",
      )}
    >
      {children}
    </li>
  );
}
