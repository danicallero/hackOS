"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ShieldIcon } from "@phosphor-icons/react/dist/csr/Shield";
import { TableIcon } from "@phosphor-icons/react/dist/csr/Table";
import { TagIcon } from "@phosphor-icons/react/dist/csr/Tag";
import { TicketIcon } from "@phosphor-icons/react/dist/csr/Ticket";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { StatusDot } from "@/components/common/status-dot";
import { UserAvatar } from "@/components/common/user-avatar";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusTone } from "@/lib/application-workflow";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { usersDirectoryKey } from "@/lib/list-resources";
import { logisticsApi } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import type { Language, UserListItem } from "@/lib/types";
import { loadUserDirectory } from "@/lib/user-directory";
import { InviteUserDialog } from "../invite-dialog";
import {
  APPLICATION_FILTER_ORDER,
  facetCounts,
  facetOptions,
  filterUsers,
  NO_APPLICATION,
  NO_ROLE,
} from "../user-filters";
import { UsersActions } from "../users-actions";

/** The record's name; a person who has not given one is known by their email. */
function fullName(u: UserListItem): string {
  return [u.name, u.surname].filter(Boolean).join(" ").trim() || u.email;
}

/** Initials come from the name, or the email when no name is on file. */
function avatarName(u: UserListItem): string {
  return [u.name, u.surname].filter(Boolean).join(" ").trim() || u.email;
}

/** H8: roles are arbitrary names now, not a fixed category set — show the name as-is. */
function roleLabel(role: UserListItem["visibleRoleName"], t: Translate): string {
  return role ?? t("roleUnassigned");
}

const COLUMN_OPTIONS = [
  "name",
  "role",
  "email",
  "application",
  "badge",
  "presence",
  "shirt",
  "language",
  "created",
] as const;
type UserColumnId = (typeof COLUMN_OPTIONS)[number];

function columnLabel(t: Translate): Record<UserColumnId, string> {
  return {
    name: t("name"),
    role: t("colRole"),
    email: t("email"),
    application: t("colApplication"),
    badge: t("badge"),
    presence: t("presence"),
    shirt: t("colShirt"),
    language: t("language"),
    created: t("colJoined"),
  };
}

const DEFAULT_COLUMNS = new Set<UserColumnId>([
  "name",
  "role",
  "email",
  "application",
  "badge",
  "created",
]);

/** Persist the visible-column choice so it survives reloads (H-usability). */
const COLUMNS_STORAGE_KEY = "hackos.users.visibleColumns";

function loadStoredColumns(): Set<UserColumnId> {
  if (typeof window === "undefined") return DEFAULT_COLUMNS;
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_COLUMNS;
    const valid = parsed.filter((id): id is UserColumnId =>
      (COLUMN_OPTIONS as readonly string[]).includes(id),
    );
    return valid.length > 0 ? new Set(valid) : DEFAULT_COLUMNS;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

function applicationLabel(status: string | null, t: Translate): string {
  if (!status) return t("noApplication");
  switch (status) {
    case "draft":
      return t("dataStatusDraft");
    case "review":
      return t("dataStatusReview");
    case "waitlist":
      return t("waitlist");
    case "waitlist_internal":
      return t("waitlistUnsent");
    case "accepted_internal":
      return t("acceptedUnsent");
    case "rejected_internal":
      return t("rejectedUnsent");
    case "accepted":
      return t("dataStatusAccepted");
    case "rejected":
      return t("dataStatusRejected");
    case "confirmed":
      return t("confirmed");
    case "declined":
      return t("declined");
    case "expired":
      return t("dataStatusExpired");
    default:
      return t("dataStatusOther");
  }
}

/** Presence needs the live occupancy set, so the column list is built per-render
 * (see `useCan(PRESENCE_SCAN | LOGISTICS_STATS)` in the page component). */
/**
 * #934: each person has a real photo or the shared deterministic mascot.
 */
function UserPhotoSlot({ user, className }: { user: UserListItem; className: string }) {
  return (
    <UserAvatar
      userId={user.id}
      decorative
      name={avatarName(user)}
      image={user.image}
      className={className}
    />
  );
}

function buildColumns(
  presentIds: Set<number> | null,
  t: Translate,
  language: Language,
): Column<UserListItem>[] {
  return [
    {
      id: "name",
      header: t("name"),
      sortValue: (u) => `${u.surname ?? ""} ${u.name ?? ""}`.trim().toLowerCase(),
      cell: (u) => (
        <div className="flex min-w-0 items-center gap-2">
          <UserPhotoSlot user={u} className="size-7 shrink-0" />
          <span className="truncate font-medium">{fullName(u)}</span>
          {u.isTestAccount && (
            <span className="text-muted-foreground shrink-0 text-xs">{t("reviewFixture")}</span>
          )}
        </div>
      ),
    },
    {
      id: "role",
      header: t("colRole"),
      sortValue: (u) => u.visibleRoleName ?? "",
      attribute: (u) => u.visibleRoleName,
      cell: (u) => (
        <span className="text-muted-foreground text-sm">{roleLabel(u.visibleRoleName, t)}</span>
      ),
    },
    {
      id: "email",
      header: t("email"),
      sortValue: (u) => u.email.toLowerCase(),
      cell: (u) => (
        // docs/ui-standard.md §3: two statuses per row at most; only the exception is worth a word.
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-muted-foreground truncate">{u.email}</span>
          {!u.emailVerified && (
            <StatusDot tone="warning" className="shrink-0 text-xs">
              {t("unverified")}
            </StatusDot>
          )}
        </div>
      ),
    },
    {
      id: "application",
      header: t("colApplication"),
      sortValue: (u) => APPLICATION_FILTER_ORDER.indexOf(u.applicationStatus ?? NO_APPLICATION),
      // docs/ui-standard.md §3: an empty cell is blank, never "No application".
      cell: (u) =>
        u.applicationStatus && (
          <StatusBadge tone={applicationStatusTone(u.applicationStatus)}>
            {applicationLabel(u.applicationStatus, t)}
          </StatusBadge>
        ),
    },
    {
      id: "badge",
      header: t("badge"),
      attribute: (u) => u.badgeId,
      cell: (u) => u.badgeId && <span className="font-mono text-xs">{u.badgeId}</span>,
    },
    {
      id: "presence",
      header: t("presence"),
      sortValue: (u) => (presentIds?.has(u.id) ? 1 : 0),
      cell: (u) =>
        presentIds?.has(u.id) ? (
          <StatusBadge tone="success">{t("present")}</StatusBadge>
        ) : (
          presentIds && <StatusBadge tone="neutral">{t("away")}</StatusBadge>
        ),
    },
    {
      id: "shirt",
      header: t("colShirt"),
      attribute: (u) => u.shirtSize,
      cell: (u) => u.shirtSize,
    },
    {
      id: "language",
      header: t("language"),
      attribute: (u) => u.language,
      cell: (u) => <span className="text-sm uppercase">{u.language}</span>,
    },
    {
      id: "created",
      header: t("colJoined"),
      align: "right",
      sortValue: (u) => Date.parse(u.createdAt),
      cell: (u) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(u.createdAt, language, "dateTime")}
        </span>
      ),
    },
  ];
}

function UserMobileRow({
  user,
  t,
  language,
  columns,
  presentIds,
}: {
  user: UserListItem;
  t: Translate;
  language: Language;
  columns: Column<UserListItem>[];
  presentIds: Set<number> | null;
}) {
  const name = fullName(user);
  const values: Record<UserColumnId, string> = {
    name,
    role: roleLabel(user.visibleRoleName, t),
    email: user.email,
    application: user.applicationStatus ? applicationLabel(user.applicationStatus, t) : "",
    badge: user.badgeId ?? "",
    presence: presentIds === null ? "" : t(presentIds.has(user.id) ? "present" : "away"),
    shirt: user.shirtSize ?? "",
    language: user.language.toUpperCase(),
    created: formatEventDate(user.createdAt, language, "dateTime"),
  };
  return (
    <Link
      href={`/users/${user.id}`}
      className="focus-visible:ring-ring flex min-w-0 items-start gap-2.5 px-2 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
    >
      <UserPhotoSlot user={user} className="mt-0.5 size-9" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          <span className="min-w-0 flex-1 wrap-anywhere font-semibold">{name}</span>
          {user.isTestAccount && (
            <span className="text-muted-foreground text-xs">{t("reviewFixture")}</span>
          )}
        </div>
        {columns.some((column) => column.id === "email") && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
            <span className="text-muted-foreground wrap-anywhere">{values.email}</span>
            {!user.emailVerified && <StatusDot tone="warning">{t("unverified")}</StatusDot>}
          </div>
        )}
        <dl className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
          {columns
            .filter(
              (column) =>
                column.id !== "name" &&
                column.id !== "email" &&
                values[column.id as UserColumnId] !== "",
            )
            .map((column) => (
              <div key={column.id} className="flex max-w-full items-baseline gap-1 wrap-anywhere">
                <dt className="text-muted-foreground">{column.header}</dt>
                <dd className="min-w-0">
                  {column.id === "application" ? (
                    <StatusBadge tone={applicationStatusTone(user.applicationStatus ?? "")}>
                      {values.application}
                    </StatusBadge>
                  ) : column.id === "presence" && presentIds !== null ? (
                    <StatusBadge tone={presentIds.has(user.id) ? "success" : "neutral"}>
                      {values.presence}
                    </StatusBadge>
                  ) : (
                    values[column.id as UserColumnId]
                  )}
                </dd>
              </div>
            ))}
        </dl>
      </div>
      <CaretRightIcon className="text-muted-foreground mt-1 size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** People › All: the full directory for `users:read` (H7, H10). */
export function AllPeopleView({ nav }: { nav: React.ReactNode }) {
  const { t, language } = useLocale();
  const isMobile = useIsMobile();
  const [inviteOpen, setInviteOpen] = useState(false);
  const COLUMN_LABEL = useMemo(() => columnLabel(t), [t]);
  const [q, setQ] = usePersistedState("users-list:q", "");
  const query = useDebouncedValue(q.trim(), 250);
  const {
    data: directory,
    error: directoryError,
    loading: directoryLoading,
    refetch: reloadUsers,
  } = useLiveQuery(
    (signal) => loadUserDirectory(signal, query),
    domainScope(SSE_TOPICS.IDENTITY),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: usersDirectoryKey(query) },
  );
  const users = useMemo(() => directory?.users ?? [], [directory]);
  const loading = directoryLoading && directory === null;
  const loadError =
    directoryError && (directory === null || isNotFoundError(directoryError))
      ? apiErrorText(directoryError, t, t("couldNotLoadUsers"))
      : null;
  const [emailSelection, setEmailFilter] = usePersistedState<string | string[]>(
    "users-list:email",
    [],
  );
  const emailFilter = Array.isArray(emailSelection)
    ? emailSelection
    : emailSelection === "all"
      ? []
      : [emailSelection];
  const [roleSelection, setRoleFilter] = usePersistedState<string | string[]>(
    "users-list:role",
    [],
  );
  const roleFilter = Array.isArray(roleSelection)
    ? roleSelection
    : roleSelection === "all"
      ? []
      : [roleSelection];
  const [spotSelection, setSpotFilter] = usePersistedState<string | string[]>(
    "users-list:spot",
    [],
  );
  // Older sessions persisted synthetic buckets ("accepted_pending",
  // "not_confirmed"); keep only real statuses so a stale value can't hide rows.
  const spotFilter = (Array.isArray(spotSelection) ? spotSelection : [spotSelection]).filter(
    (status) => APPLICATION_FILTER_ORDER.includes(status),
  );
  const [visibleColumns, setVisibleColumns] = useState<Set<UserColumnId>>(DEFAULT_COLUMNS);
  const [columnsHydrated, setColumnsHydrated] = useState(false);
  const canScanPresence = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canInvite = useCan(CAPABILITIES.INVITES_MANAGE);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const showPresence = canScanPresence || canStats;
  const [presentIds, setPresentIds] = useState<Set<number> | null>(null);

  // Restore the saved column choice on mount (after hydration to avoid a
  // server/client mismatch — a lazy useState initializer would read
  // localStorage during the client's first render, which is the render
  // hydration diffs against the server-rendered DEFAULT_COLUMNS markup),
  // then persist any change back to localStorage.
  useEffect(() => {
    setVisibleColumns(loadStoredColumns());
    setColumnsHydrated(true);
  }, []);

  useEffect(() => {
    if (!columnsHydrated) return;
    try {
      window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify([...visibleColumns]));
    } catch {
      // Storage unavailable (private mode, quota) — non-fatal.
    }
  }, [visibleColumns, columnsHydrated]);

  // Live occupancy for the optional Presence column — only fetched for staff
  // who could otherwise see it via the presence/stats panels anyway.
  const loadPresence = useCallback(() => {
    if (!showPresence) {
      setPresentIds(null);
      return () => {};
    }
    let cancelled = false;
    logisticsApi
      .presenceEstimate()
      .then((r) => {
        if (!cancelled) setPresentIds(new Set(r.present));
      })
      .catch(() => {
        if (!cancelled) setPresentIds(null);
      });
    return () => {
      cancelled = true;
    };
  }, [showPresence]);

  useEffect(() => {
    return loadPresence();
  }, [loadPresence]);

  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], () => {
    loadPresence();
  });

  const selection = { email: emailFilter, role: roleFilter, spot: spotFilter };
  const filteredUsers = useMemo(
    () => filterUsers(users, { email: emailFilter, role: roleFilter, spot: spotFilter }),
    [users, emailFilter, roleFilter, spotFilter],
  );
  const hasFilters =
    q.trim().length > 0 || emailFilter.length > 0 || roleFilter.length > 0 || spotFilter.length > 0;
  const counts = facetCounts(users, selection);
  const roleFilterOptions = facetOptions(users, "role", roleFilter);
  const spotFilterOptions = facetOptions(users, "spot", spotFilter);

  function clearUserFilters() {
    setQ("");
    setEmailFilter([]);
    setRoleFilter([]);
    setSpotFilter([]);
    document.getElementById("user-search")?.focus();
  }

  const availableColumnOptions = useMemo(
    () => COLUMN_OPTIONS.filter((id) => id !== "presence" || showPresence),
    [showPresence],
  );

  const columns = useMemo(
    () =>
      buildColumns(presentIds, t, language).filter(
        (column) =>
          visibleColumns.has(column.id as UserColumnId) &&
          (column.id !== "presence" || showPresence),
      ),
    [visibleColumns, presentIds, showPresence, t, language],
  );

  function toggleColumn(id: UserColumnId, checked: boolean) {
    setVisibleColumns((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else if (next.size > 1) next.delete(id);
      return next;
    });
  }

  const filters: FilterDefinition[] = [
    {
      id: "spot",
      label: t("colApplication"),
      icon: TicketIcon,
      type: "multiple",
      value: spotFilter,
      onChange: (values) => setSpotFilter([...values]),
      options: spotFilterOptions.map((status) => ({
        value: status,
        label: applicationLabel(status === NO_APPLICATION ? null : status, t),
        tone: status === NO_APPLICATION ? "neutral" : applicationStatusTone(status),
        count: counts.spot.get(status) ?? 0,
      })),
    },
    {
      id: "role",
      label: t("colRole"),
      icon: ShieldIcon,
      type: "multiple",
      value: roleFilter,
      onChange: (values) => setRoleFilter([...values]),
      options: roleFilterOptions.map((name) => ({
        value: name,
        label: name === NO_ROLE ? t("roleUnassigned") : name,
        count: counts.role.get(name) ?? 0,
      })),
    },
    {
      id: "email",
      label: t("email"),
      icon: EnvelopeSimpleIcon,
      type: "multiple",
      value: emailFilter,
      onChange: (values) => setEmailFilter([...values]),
      options: [
        {
          value: "verified",
          label: t("verified"),
          tone: "success",
          count: counts.email.get("verified") ?? 0,
        },
        {
          value: "unverified",
          label: t("unverified"),
          tone: "warning",
          count: counts.email.get("unverified") ?? 0,
        },
      ],
    },
  ];

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("workspacePeople")}
        nav={nav}
        count={users.length > 0 ? users.length : undefined}
        primaryAction={!isMobile && canInvite && <InviteUserDialog />}
        secondaryActions={!isMobile && <UsersActions users={filteredUsers} />}
        mobileAction={
          isMobile && (
            <UsersActions
              users={filteredUsers}
              onInvite={canInvite ? () => setInviteOpen(true) : undefined}
            />
          )
        }
      />
      {isMobile && canInvite && <InviteUserDialog open={inviteOpen} onOpenChange={setInviteOpen} />}

      <div className="space-y-4">
        {/* docs/ui-standard.md §3: a first-time empty list replaces the toolbar too. */}
        {(loading || loadError || hasFilters || users.length > 0) && (
          <ListToolbar
            search={{ id: "user-search", label: t("searchUsers"), value: q, onValueChange: setQ }}
            filters={filters}
            actions={
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    variant="outline"
                    size={isMobile ? "icon" : "default"}
                    label={t(isMobile ? "tagsLabel" : "columnsLabel")}
                  >
                    {isMobile ? <TagIcon aria-hidden="true" /> : <TableIcon aria-hidden="true" />}
                    {!isMobile && t("columnsLabel")}
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{t("visibleFields")}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {availableColumnOptions.map((id) => (
                    <DropdownMenuCheckboxItem
                      key={id}
                      checked={visibleColumns.has(id)}
                      onCheckedChange={(checked) => toggleColumn(id, checked === true)}
                      disabled={visibleColumns.size === 1 && visibleColumns.has(id)}
                    >
                      {COLUMN_LABEL[id]}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            }
          />
        )}
        {hasFilters && (
          <span
            role="status"
            aria-live="polite"
            className="text-muted-foreground block text-xs tabular-nums"
          >
            {t("tableResultCount", { count: filteredUsers.length })}
          </span>
        )}

        <DataTable
          columns={columns}
          data={filteredUsers}
          getRowId={(u) => String(u.id)}
          stateKey="users-list"
          getRowHref={(u) => `/users/${u.id}`}
          renderMobileRow={(u) => (
            <UserMobileRow
              user={u}
              t={t}
              language={language}
              columns={columns}
              presentIds={presentIds}
            />
          )}
          hideConstantColumns
          pageSize={50}
          pageSizeOptions={[25, 50, 100, 200]}
          loading={loading}
          error={loadError ? { message: loadError, onRetry: () => reloadUsers() } : undefined}
          empty={{
            title: t("noUsersYet"),
            art: "people",
          }}
          filteredEmpty={{ active: hasFilters, onClear: clearUserFilters }}
        />
      </div>
    </PageLayout>
  );
}
