"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ChecksIcon } from "@phosphor-icons/react/dist/csr/Checks";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useCallback, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { type Column, DataTable } from "@/components/common/data-table";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useRoles } from "@/hooks/use-roles";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import type { EnterpriseInviteLink, InviteListItem, UserInviteLink } from "@/lib/types";
import { InviteUserDialog } from "./invite-dialog";

type Redemption = {
  email: string;
  name: string | null;
  redeemedAt: string;
  redeemedIp: string | null;
  redeemedUserAgent: string | null;
};
type InviteStatus = "active" | "expired" | "used" | "withdrawn" | "exhausted";
type Record = {
  key: string;
  id: number;
  source: "email" | "user-link" | "enterprise-link";
  label: string;
  url: string | null;
  enterprise: string | null;
  roles: number[];
  max: number | null;
  used: number;
  status: InviteStatus;
  expires: string | null;
  usedAt: string | null;
  usedByName: string | null;
  usedByEmail: string | null;
  created: string;
  createdBy: string | null;
  redemptions: Redemption[];
  token: string | null;
};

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

function statusLabel(status: InviteStatus, t: Translate): string {
  return t(STATUS_LABEL_KEY[status]);
}

/** The persistent invitation workspace (#777): one composer, one list, one inspector. */
export function InvitationsScreen({ sponsorOnly = false }: { sponsorOnly?: boolean }) {
  const { t, language } = useLocale();
  const copy = useCopyToClipboard();
  const { roles, error: rolesError, reload: reloadRoles } = useRoles({ enabled: !sponsorOnly });
  const [statusFilter, setStatusFilter] = useState<InviteStatus | "all">("active");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Record | null>(null);
  const [expiring, setExpiring] = useState(false);
  const [resending, setResending] = useState(false);

  const emailResource = useServerResource(
    ["invites", "email"],
    (signal) => api.get<InviteListItem[]>("/api/invites", { signal, query: { status: "all" } }),
    { enabled: !sponsorOnly },
  );
  const userLinkResource = useServerResource(["invites", "user-links"], (signal) =>
    api.get<UserInviteLink[]>("/api/invites/user-links", { signal }),
  );
  const enterpriseLinkResource = useServerResource(["invites", "enterprise-links"], (signal) =>
    api.get<EnterpriseInviteLink[]>("/api/invites/enterprise-links", { signal }),
  );
  const { reload: reloadEmails } = emailResource;
  const emails = sponsorOnly ? null : emailResource.data;
  const { data: links, reload: reloadUserLinks } = userLinkResource;
  const { data: enterpriseLinks, reload: reloadEnterpriseLinks } = enterpriseLinkResource;
  const loading =
    emailResource.loading || userLinkResource.loading || enterpriseLinkResource.loading;
  const error = emailResource.error ?? userLinkResource.error ?? enterpriseLinkResource.error;
  const loadFailure = error
    ? apiErrorText(error, t, t("couldNotLoadInvitations"))
    : rolesError
      ? apiErrorText(rolesError, t, t("couldNotLoadRoles"))
      : null;
  const load = useCallback(() => {
    if (!sponsorOnly) reloadEmails();
    reloadUserLinks();
    reloadEnterpriseLinks();
  }, [sponsorOnly, reloadEmails, reloadUserLinks, reloadEnterpriseLinks]);

  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], () => {
    if (!sponsorOnly) reloadEmails();
    reloadUserLinks();
  });
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], reloadEnterpriseLinks);

  const retryLoad = useCallback(() => {
    load();
    if (!sponsorOnly) reloadRoles();
  }, [load, sponsorOnly, reloadRoles]);

  const roleNames = useMemo(
    () => new Map(roles.map((role) => [role.id, role.name] as const)),
    [roles],
  );

  const rows = useMemo<Record[]>(
    () =>
      [
        ...(emails ?? []).map((item) => ({
          key: `email:${item.id}`,
          id: item.id,
          source: "email" as const,
          label: item.email,
          url: null,
          enterprise: item.enterpriseId ? `#${item.enterpriseId}` : null,
          roles: item.roleIds,
          max: 1,
          used: 0,
          status: item.status,
          expires: item.expiresAt,
          usedAt: item.usedAt,
          usedByName: item.usedByName,
          usedByEmail: item.usedByEmail,
          created: item.createdAt,
          createdBy: null,
          redemptions: [],
          token: item.token,
        })),
        ...(links ?? []).map((item) => ({
          key: `user-link:${item.id}`,
          id: item.id,
          source: "user-link" as const,
          label: item.url,
          url: item.url,
          enterprise: item.enterpriseName,
          roles: item.roleIds,
          max: item.maxRedeems,
          used: item.redeemedCount,
          status: item.status,
          expires: item.expiresAt,
          usedAt: null,
          usedByName: null,
          usedByEmail: null,
          created: item.createdAt,
          createdBy: item.createdByName,
          redemptions: item.redemptions,
          token: null,
        })),
        ...(enterpriseLinks ?? []).map((item) => ({
          key: `enterprise-link:${item.id}`,
          id: item.id,
          source: "enterprise-link" as const,
          label: item.url,
          url: item.url,
          enterprise: item.enterpriseName,
          roles: [],
          max: item.maxRedeems,
          used: item.redeemedCount,
          status: item.status,
          expires: item.expiresAt,
          usedAt: null,
          usedByName: null,
          usedByEmail: null,
          created: item.createdAt,
          createdBy: item.createdByName,
          redemptions: item.redemptions,
          token: null,
        })),
      ].sort((a, b) => b.created.localeCompare(a.created)),
    [emails, links, enterpriseLinks],
  );

  const visibleRows = useMemo(() => {
    const query = normalizeSearchText(search);
    return rows.filter(
      (row) =>
        (statusFilter === "all" || row.status === statusFilter) &&
        (!query || normalizeSearchText(`${row.label} ${row.enterprise ?? ""}`).includes(query)),
    );
  }, [rows, statusFilter, search]);

  const columns: Column<Record>[] = [
    {
      id: "recipient",
      header: t("recipient"),
      cell: (row) =>
        row.source === "email" ? (
          <span className="font-medium">{row.label}</span>
        ) : (
          <span className="font-medium">{t("inviteLink")}</span>
        ),
    },
    {
      id: "grants",
      header: t("rolesTitle"),
      cell: (row) => (
        <span className="text-muted-foreground text-sm">
          {row.enterprise ??
            (row.roles.length ? `${row.roles.length} ${t("rolesTitle").toLowerCase()}` : "—")}
        </span>
      ),
    },
    {
      id: "status",
      header: t("inviteStatus"),
      cell: (row) => (
        <StatusBadge tone={STATUS_TONE[row.status]}>{statusLabel(row.status, t)}</StatusBadge>
      ),
    },
    {
      id: "uses",
      header: t("redemptionsLabel"),
      cell: (row) => (
        <span className="tabular-nums text-sm">
          {row.source === "email"
            ? "—"
            : row.max === null
              ? t("redeemedUnlimitedLabel", { used: row.used })
              : t("redeemedCountLabel", { used: row.used, maximum: row.max })}
        </span>
      ),
    },
    {
      id: "expires",
      header: t("colExpires"),
      cell: (row) => (
        <span className="text-muted-foreground text-sm">
          {row.expires ? formatEventDate(row.expires, language, "dateTime") : t("linkNeverExpires")}
        </span>
      ),
    },
    {
      id: "created",
      header: t("created"),
      sortValue: (row) => row.created,
      cell: (row) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(row.created, language, "dateTime")}
        </span>
      ),
    },
    {
      id: "copy",
      header: <span className="sr-only">{t("copyInviteLink")}</span>,
      align: "right",
      width: "w-12",
      cell: (row) =>
        row.url ? (
          <IconButton
            variant="ghost"
            size="icon-sm"
            label={t("copyInviteLink")}
            onClick={(event) => {
              event.stopPropagation();
              void copy(row.url as string);
            }}
          >
            <CopyIcon className="size-4" aria-hidden="true" />
          </IconButton>
        ) : null,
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
      if (selected.source === "email") reloadEmails();
      else if (selected.source === "user-link") reloadUserLinks();
      else reloadEnterpriseLinks();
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

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("invitationManagement")}
        actions={
          <InviteUserDialog
            onChanged={(method) => (method === "email" ? reloadEmails() : reloadUserLinks())}
            sponsorOnly={sponsorOnly}
          />
        }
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
              setStatusFilter(value as InviteStatus | "all");
              setSelected(null);
            },
            options: [
              { value: "active", label: t("linkStatusActive"), tone: "success" },
              { value: "expired", label: t("linkStatusExpired"), tone: "neutral" },
              { value: "used", label: t("inviteStatusUsed"), tone: "info" },
              { value: "withdrawn", label: t("linkStatusWithdrawn"), tone: "neutral" },
              { value: "exhausted", label: t("linkStatusExhausted"), tone: "warning" },
              { value: "all", label: t("allStatuses") },
            ],
          },
        ]}
      />
      <DataTable
        columns={columns}
        data={visibleRows}
        getRowId={(row) => row.key}
        getRowLabel={(row) => row.label}
        onRowClick={setSelected}
        loading={loading}
        error={loadFailure ? { message: loadFailure, onRetry: retryLoad } : undefined}
        empty={{ title: t("noActiveInvitations") }}
      />
      <SidePanelEditor
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        icon={selected?.source === "email" ? EnvelopeSimpleIcon : LinkIcon}
        title={selected?.source === "email" ? selected.label : t("inviteLink")}
        className="w-[min(40rem,calc(100vw-1rem))] sm:w-[min(40rem,calc(100vw-2rem))]"
        footer={
          selected ? (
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
                <AlertModal
                  trigger={
                    <Button variant="destructive">
                      <ProhibitIcon className="size-4" aria-hidden="true" /> {t("expire")}
                    </Button>
                  }
                  title={t("withdrawLinkTitle")}
                  description={t("withdrawLinkDesc")}
                  cancelLabel={t("cancel")}
                  confirmLabel={t("expire")}
                  destructive
                  pending={expiring}
                  onConfirm={() => void expire()}
                />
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
                  {selected.roles.length ? (
                    <span className="wrap-anywhere">
                      {selected.roles
                        .map((roleId) => roleNames.get(roleId) ?? `#${roleId}`)
                        .join(", ")}
                    </span>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              {selected.enterprise && (
                <div>
                  <dt className="text-muted-foreground">{t("enterpriseLabel")}</dt>
                  <dd>{selected.enterprise}</dd>
                  <p className="mt-1 text-muted-foreground text-xs">{t("sponsorRoleAutomatic")}</p>
                </div>
              )}
            </dl>
            <section className="space-y-4">
              <h2 className="type-section-title">{t("created")}</h2>
              <ol className="space-y-0 text-sm">
                {selected.expires && (
                  <li className="relative border-l pb-5 pl-5 before:absolute before:-left-1.25 before:top-1 before:size-2 before:rounded-full before:bg-muted-foreground">
                    <p className="font-medium">
                      {new Date(selected.expires) <= new Date()
                        ? t("linkStatusExpired")
                        : t("colExpires")}
                    </p>
                    <time className="text-muted-foreground text-xs">
                      {formatEventDate(selected.expires, language, "dateTime")}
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
                        {redemption.redeemedIp ? ` · ${redemption.redeemedIp}` : ""}
                        {redemption.redeemedUserAgent ? ` · ${redemption.redeemedUserAgent}` : ""}
                      </time>
                    </li>
                  ))}
                <li className="relative pl-5 before:absolute before:-left-1.25 before:top-1 before:size-2 before:rounded-full before:bg-foreground">
                  <p className="font-medium">
                    {selected.createdBy
                      ? `${selected.createdBy} · ${selected.source === "email" ? t("invitationSent") : t("inviteLinkCreated")}`
                      : selected.source === "email"
                        ? t("invitationSent")
                        : t("inviteLinkCreated")}
                  </p>
                  <time className="text-muted-foreground text-xs">
                    {formatEventDate(selected.created, language, "dateTime")}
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
