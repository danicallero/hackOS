"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { LockIcon } from "@phosphor-icons/react/dist/csr/Lock";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageSection } from "@/components/common/page-section";
import {
  PermissionStateControl,
  permissionStateMessageKey,
} from "@/components/common/permission-state-control";
import { PlainButton } from "@/components/common/plain-button";
import { PropertyList, SelectProperty, TextProperty } from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { SearchField } from "@/components/common/search-field";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { capabilityTitle, filterCapabilityGroups } from "@/lib/capability-presentation";
import { useLocale } from "@/lib/i18n";
import type { PermissionState, RoleSeedDiff, RoleSummary, UserListItem } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { cn } from "@/lib/utils";
import { GrantRulesPanel } from "./grant-rules-panel";
import { userDisplayName } from "./helpers";
import type { RoleDetailsPatch } from "./use-roles";

type CapabilityStateMap = Record<string, PermissionState>;

function toStateMap(role: RoleSummary): CapabilityStateMap {
  const map: CapabilityStateMap = {};
  for (const { capability, state } of role.capabilities) map[capability] = state;
  return map;
}

/**
 * H8: one role's record (T2): Permissions, Members and Rules views, with
 * name, visibility and event access edited in its property panel. Every save
 * calls back into the parent, which owns the roles and re-syncs this one in
 * place; this component holds only in-progress edits.
 */
export function RoleEditor({
  role,
  roles,
  users,
  onSaveDetails,
  onSaveCapabilities,
  onAddMember,
  onRemoveMember,
  onRemoveMembers,
  onDelete,
  searchUsers,
  loadSeedDiff,
  onResetToDefault,
}: {
  role: RoleSummary;
  /** The whole hierarchy, to show what an inherited capability depends on. */
  roles: RoleSummary[];
  users: Map<number, UserListItem>;
  /** Saves one property; rejects on failure (the panel reports it). */
  onSaveDetails: (patch: Partial<RoleDetailsPatch>) => Promise<void>;
  onSaveCapabilities: (
    capabilities: { capability: string; state: PermissionState }[],
  ) => Promise<void>;
  onAddMember: (userId: number, user?: UserListItem) => Promise<void>;
  onRemoveMember: (userId: number) => Promise<void>;
  /** Bulk removal (H8): parallelizes the same per-user DELETE, surfaces partial failures. */
  onRemoveMembers: (userIds: number[]) => Promise<void>;
  onDelete: () => Promise<void>;
  searchUsers: (query: string) => Promise<UserOption[]>;
  /** H8: only meaningful when role.isSeeded — reports drift from role_seed_defaults. */
  loadSeedDiff: () => Promise<RoleSeedDiff>;
  onResetToDefault: () => Promise<void>;
}) {
  const { t } = useLocale();
  const { tab, hrefFor } = useUrlTab({
    values: ["capabilities", "members", "grantRules"] as const,
    defaultValue: "capabilities",
    aliases: { display: "capabilities", overview: "capabilities", advanced: "capabilities" },
  });

  // H8: is_protected is the real, DB-enforced lockout (assertNotProtectedRole,
  // role-authority.ts) — every control this UI disables mirrors exactly what
  // the server refuses. system:superadmin is the only role that carries this
  // flag today, but the check is generic for any future protected role.
  const isProtected = role.isProtected;

  const [caps, setCaps] = useState<CapabilityStateMap>(() => toStateMap(role));
  useEffect(() => {
    setCaps(toStateMap(role));
  }, [role]);
  const [savingCaps, setSavingCaps] = useState(false);
  const [capQuery, setCapQuery] = useState("");
  const capsDirty = JSON.stringify(caps) !== JSON.stringify(toStateMap(role));

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // H8: seeded roles can drift from their seed-time snapshot as
  // an admin edits their capabilities; re-check on every role change (and
  // after every capability save/reset, since applyRole gives us a new
  // `role` object) so the "reset to default" banner tracks live drift.
  const [seedDiff, setSeedDiff] = useState<RoleSeedDiff | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loadSeedDiff is a fresh closure per render (like searchUsers); depending only on role identity is intentional.
  useEffect(() => {
    let active = true;
    if (!role.isSeeded) {
      setSeedDiff(null);
      return;
    }
    loadSeedDiff()
      .then((d) => {
        if (active) setSeedDiff(d);
      })
      .catch(() => {
        if (active) setSeedDiff(null);
      });
    return () => {
      active = false;
    };
  }, [role]);

  async function confirmReset() {
    setResetting(true);
    try {
      await onResetToDefault();
    } finally {
      setResetting(false);
      setResetOpen(false);
    }
  }

  // Split by the saved state, not the pending one, so a row never moves under the pointer.
  const groups = useMemo(() => {
    const allowed = new Set(
      role.capabilities.filter((c) => c.state === "allow").map((c) => c.capability),
    );
    const matching = filterCapabilityGroups(capQuery, t);
    return [
      {
        label: "capabilitiesAllowedByRole" as const,
        capabilities: matching.flatMap((g) => g.capabilities.filter((cap) => allowed.has(cap))),
      },
      ...matching.map((g) => ({
        label: g.label,
        capabilities: g.capabilities.filter((cap) => !allowed.has(cap)),
      })),
    ].filter((g) => g.capabilities.length > 0);
  }, [capQuery, role, t]);

  const lowerRoles = useMemo(
    () =>
      roles
        .filter((r) => !r.deletedAt && r.position < role.position)
        .sort((a, b) => b.position - a.position),
    [roles, role.position],
  );

  /** The lower roles that decide `cap` for a member who also holds them (H8). */
  function inheritedFrom(cap: string): InheritSources | undefined {
    const deciding = lowerRoles.flatMap((r) => {
      const state = r.capabilities.find((c) => c.capability === cap)?.state;
      if (state !== "allow" && state !== "deny") return [];
      const key = state === "allow" ? "capabilityInheritAllows" : "capabilityInheritDenies";
      return [{ name: r.name, detail: t(key, { role: r.name }) }];
    });
    if (deciding.length === 0) return undefined;
    const shown = deciding.slice(0, 2).map((r) => r.name);
    const rest = deciding.length - shown.length;
    return {
      summary: t("capabilityInheritAlso", {
        roles: rest > 0 ? `${shown.join(", ")} +${rest}` : shown.join(", "),
      }),
      detail: t("capabilityInheritedFrom", {
        sources: deciding.map((r) => r.detail).join(", "),
      }),
    };
  }

  async function submitCaps() {
    setSavingCaps(true);
    try {
      await onSaveCapabilities(
        Object.entries(caps).map(([capability, state]) => ({ capability, state })),
      );
    } finally {
      setSavingCaps(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  }

  const capabilitiesSection = (
    <>
      {seedDiff?.hasDrifted && (
        <PageSection
          title={t("roleDriftedFromDefault")}
          action={
            <Button variant="outline" onClick={() => setResetOpen(true)}>
              {t("resetToDefault")}
            </Button>
          }
        >
          {null}
        </PageSection>
      )}
      {/* The Permissions view names this panel (H8). */}
      <div className="space-y-3">
        {isProtected && (
          <p className="text-muted-foreground text-sm text-pretty">{t("superadminLockedDesc")}</p>
        )}
        <div className="max-w-100">
          <SearchField
            label={t("searchCapabilitiesPlaceholder")}
            value={capQuery}
            onValueChange={setCapQuery}
          />
        </div>
        {groups.length === 0 ? (
          <EmptyState
            art="filters"
            title={t("noResultsLabel")}
            action={
              <Button variant="outline" onClick={() => setCapQuery("")}>
                {t("clearSearch")}
              </Button>
            }
          />
        ) : (
          <div className="divide-border/60 divide-y border-y">
            {groups.map((group) => (
              <CapabilityGroup
                key={group.label}
                label={t(group.label)}
                capabilities={group.capabilities}
                caps={caps}
                inheritedFrom={isProtected ? undefined : inheritedFrom}
                disabled={isProtected}
                onChange={(cap, state) => setCaps((prev) => ({ ...prev, [cap]: state }))}
              />
            ))}
          </div>
        )}
        {!isProtected && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitCaps();
            }}
          >
            <ContextualSaveBar
              dirty={capsDirty}
              pending={savingCaps}
              onDiscard={() => setCaps(toStateMap(role))}
            />
          </form>
        )}
      </div>
    </>
  );

  const membersSection = (
    <MembersPanel
      role={role}
      users={users}
      disabled={isProtected}
      onAdd={onAddMember}
      onRemove={onRemoveMember}
      onRemoveMany={onRemoveMembers}
      search={searchUsers}
    />
  );

  // H8: per-role automatic grant/revoke rules — scoped to `role` (the rules
  // that target it), reusing GrantRulesPanel's list/create/edit/delete logic
  // in its scoped mode. The role picker in that mode is dropped entirely
  // (you're already looking at the role), so no roles catalog is passed
  // down here. A protected role can never be a rule's target (server-
  // enforced), so this mirrors Capabilities/Members and disables mutation
  // rather than hiding the tab.
  const grantRulesSection = <GrantRulesPanel scopedRole={role} disabled={isProtected} />;

  const deleteModal = (
    <AlertModal
      open={deleteOpen}
      onOpenChange={setDeleteOpen}
      title={t("deleteRoleQuestionInline", { name: role.name })}
      description={t("permanentlyRemovesRoleDesc")}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteRole")}
      destructive
      pending={deleting}
      onConfirm={confirmDelete}
    />
  );

  const resetModal = (
    <AlertModal
      open={resetOpen}
      onOpenChange={setResetOpen}
      title={t("resetToDefaultTitle", { name: role.name })}
      description={t("resetToDefaultDescription")}
      cancelLabel={t("cancel")}
      confirmLabel={t("resetToDefault")}
      pending={resetting}
      onConfirm={confirmReset}
    >
      {seedDiff && seedDiff.diff.length > 0 && (
        <ul className="divide-border max-h-64 divide-y overflow-y-auto rounded-control border text-sm">
          {seedDiff.diff.map((entry) => (
            <li
              key={entry.capability}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <span className="text-sm">{capabilityTitle(entry.capability, t)}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {t(permissionStateMessageKey(entry.current))} →{" "}
                {t(permissionStateMessageKey(entry.default))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </AlertModal>
  );

  const yesNo = [
    { value: "yes", label: t("booleanYes") },
    { value: "no", label: t("booleanNo") },
  ];
  const allowedCount = role.capabilities.filter((c) => c.state === "allow").length;

  return (
    <RecordLayout
      header={
        <PageHeader
          context={<BackLink href="/permissions" label={t("rolesTitle")} />}
          title={role.name}
          state={
            isProtected ? (
              <StatusBadge
                icon={<LockIcon aria-hidden="true" />}
                className="text-muted-foreground font-normal"
              >
                {t("systemRoleBadge")}
              </StatusBadge>
            ) : undefined
          }
          meta={
            <KeyFacts>
              <span key="members">{t("roleMembersCount", { count: role.memberIds.length })}</span>
              <span key="allowed">{t("roleAllowedCount", { count: allowedCount })}</span>
            </KeyFacts>
          }
          secondaryActions={
            isProtected ? undefined : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton label={t("moreActions")} variant="outline">
                    <DotsThreeIcon aria-hidden="true" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
                    <TrashIcon aria-hidden="true" />
                    {t("deleteRole")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )
          }
        />
      }
      views={
        <UnderlineNav
          label={t("roleSections")}
          items={(
            [
              ["capabilities", t("capabilitiesLabel")],
              ["members", t("membersTitle")],
              ["grantRules", t("grantRulesTitle")],
            ] as const
          ).map(([value, label]) => ({
            href: hrefFor(value),
            label,
            current: tab === value,
            count: value === "members" ? role.memberIds.length : undefined,
          }))}
        />
      }
      aside={
        <PropertyList title={t("roleDetailsTitle")}>
          <TextProperty
            label={t("name")}
            value={role.name}
            maxLength={200}
            disabled={isProtected}
            onSave={async (name) => {
              if (name) await onSaveDetails({ name });
            }}
          />
          <SelectProperty
            label={t("roleVisibleProperty")}
            value={role.isVisible ? "yes" : "no"}
            options={yesNo}
            disabled={isProtected}
            onSave={(value) => onSaveDetails({ isVisible: value === "yes" })}
          />
          <SelectProperty
            label={t("eventAccessProperty")}
            value={role.eventAccess ? "yes" : "no"}
            options={yesNo}
            disabled={isProtected}
            onSave={(value) => onSaveDetails({ eventAccess: value === "yes" })}
          />
        </PropertyList>
      }
    >
      {tab === "capabilities" && capabilitiesSection}
      {tab === "members" && membersSection}
      {tab === "grantRules" && grantRulesSection}
      {deleteModal}
      {resetModal}
    </RecordLayout>
  );
}

interface InheritSources {
  summary: string;
  detail: string;
}

function CapabilityGroup({
  label,
  capabilities,
  caps,
  inheritedFrom,
  disabled,
  onChange,
}: {
  label: string;
  capabilities: string[];
  caps: CapabilityStateMap;
  inheritedFrom?: (cap: string) => InheritSources | undefined;
  disabled: boolean;
  onChange: (cap: string, state: PermissionState) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  return (
    <TooltipProvider>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <PlainButton
            type="button"
            className="button-interaction hover:bg-muted/50 flex min-h-10 w-full items-center justify-between gap-2 px-1 text-left"
          >
            <span className="type-label text-muted-foreground">{label}</span>
            <CaretDownIcon
              aria-hidden
              className={cn(
                "text-muted-foreground size-4 transition-transform",
                open && "rotate-180",
              )}
            />
          </PlainButton>
        </CollapsibleTrigger>
        <CollapsibleContent className="divide-border/60 divide-y border-t border-border/60">
          {capabilities.map((cap) => {
            const state = caps[cap] ?? "inherit";
            const source = state === "inherit" ? inheritedFrom?.(cap) : undefined;
            return (
              <div
                key={cap}
                className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2 pl-1"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <p className="type-label text-pretty">{capabilityTitle(cap, t)}</p>
                  {source && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users reach the full list the same way as hover. */}
                        <p tabIndex={0} className="text-muted-foreground w-fit text-xs">
                          {source.summary}
                        </p>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-80 text-pretty">
                        {source.detail}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
                <PermissionStateControl
                  state={state}
                  disabled={disabled}
                  hints={{ inherit: t("capabilityInheritRule") }}
                  onChange={(next) => onChange(cap, next)}
                />
              </div>
            );
          })}
        </CollapsibleContent>
      </Collapsible>
    </TooltipProvider>
  );
}

function MembersPanel({
  role,
  users,
  disabled,
  onAdd,
  onRemove,
  onRemoveMany,
  search,
}: {
  role: RoleSummary;
  users: Map<number, UserListItem>;
  disabled: boolean;
  onAdd: (userId: number, user?: UserListItem) => Promise<void>;
  onRemove: (userId: number) => Promise<void>;
  onRemoveMany: (userIds: number[]) => Promise<void>;
  search: (query: string) => Promise<UserOption[]>;
}) {
  const { t } = useLocale();
  const [pickedId, setPickedId] = useState("");
  const [pickedUser, setPickedUser] = useState<UserListItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkRemoving, setBulkRemoving] = useState(false);

  const existingSet = useMemo(() => new Set(role.memberIds), [role.memberIds]);
  const searchExcludingMembers = useMemo(
    () => async (query: string) => (await search(query)).filter((u) => !existingSet.has(u.id)),
    [search, existingSet],
  );

  // Drop any selected id that's no longer a member (removed elsewhere, or
  // this role's membership changed under us via the live refresh).
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => existingSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [existingSet]);

  async function handleAdd() {
    if (!pickedId) return;
    setAdding(true);
    try {
      await onAdd(Number(pickedId), pickedUser ?? undefined);
      setPickedId("");
      setPickedUser(null);
    } finally {
      setAdding(false);
    }
  }

  function toggleOne(id: number, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function handleBulkRemove() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkRemoving(true);
    try {
      await onRemoveMany(ids);
      setSelectedIds(new Set());
    } finally {
      setBulkRemoving(false);
    }
  }

  const allSelected =
    role.memberIds.length > 0 && role.memberIds.every((id) => selectedIds.has(id));

  return (
    // The Members view names this panel (H8).
    <div className="space-y-3">
      {disabled && (
        <p className="text-muted-foreground text-sm text-pretty">{t("superadminLockedDesc")}</p>
      )}
      {!disabled && (
        <div className="flex max-w-xl flex-wrap items-center gap-2">
          <UserPicker
            value={pickedId}
            onChange={(value, user) => {
              setPickedId(value);
              setPickedUser((user as UserListItem | null) ?? null);
            }}
            search={searchExcludingMembers}
            className="min-w-56 flex-1"
          />
          <Button disabled={!pickedId || adding} onClick={handleAdd} loading={adding}>
            <UserPlusIcon aria-hidden="true" /> {t("addAction")}
          </Button>
        </div>
      )}
      {role.memberIds.length === 0 ? (
        <EmptyState art="people" inline title={t("noMembersYetPeriod")} />
      ) : (
        <ul className="divide-border/60 divide-y border-y border-border/60">
          {!disabled && role.memberIds.length > 1 && (
            <li className="flex min-h-10 items-center justify-between gap-3 pl-1">
              <span className="flex items-center gap-3">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) =>
                    setSelectedIds(checked ? new Set(role.memberIds) : new Set())
                  }
                  aria-label={t("selectAll")}
                />
                {selectedIds.size > 0 && (
                  <span className="text-muted-foreground text-xs">
                    {t("selectedCount", { count: selectedIds.size })}
                  </span>
                )}
              </span>
              {selectedIds.size > 0 && (
                <Button
                  variant="destructive"
                  disabled={bulkRemoving}
                  onClick={handleBulkRemove}
                  loading={bulkRemoving}
                >
                  <TrashIcon aria-hidden="true" />
                  {selectedIds.size === 1
                    ? t("removeRoleFromMembersOne", { count: selectedIds.size })
                    : t("removeRoleFromMembersOther", { count: selectedIds.size })}
                </Button>
              )}
            </li>
          )}
          {role.memberIds.map((id) => {
            const user = users.get(id);
            return (
              <li key={id} className="flex min-h-14 items-center justify-between gap-3 py-2 pl-1">
                <div className="flex min-w-0 items-center gap-3">
                  {!disabled && (
                    <Checkbox
                      checked={selectedIds.has(id)}
                      onCheckedChange={(checked) => toggleOne(id, Boolean(checked))}
                      aria-label={t("selectRow")}
                    />
                  )}
                  <div className="min-w-0">
                    <Link
                      href={`/users/${id}`}
                      className="block truncate type-label hover:underline"
                    >
                      {user ? userDisplayName(user, t) : t("userNumberFallback", { id })}
                    </Link>
                    {user?.email && (
                      <p className="text-muted-foreground truncate text-xs">{user.email}</p>
                    )}
                  </div>
                </div>
                {!disabled && (
                  <IconButton
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => onRemove(id)}
                    label={t("removeMemberAria", { id })}
                  >
                    <TrashIcon aria-hidden="true" />
                  </IconButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
