"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/csr/UsersThree";
import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { EmptyState } from "@/components/common/empty-state";
import { InfoHint } from "@/components/common/info-hint";
import { SelectionStatus } from "@/components/common/list-toolbar";
import { MoreMenu } from "@/components/common/more-menu";
import { PageHeader } from "@/components/common/page-header";
import { PageSection } from "@/components/common/page-section";
import {
  PermissionStateControl,
  permissionStateMessageKey,
} from "@/components/common/permission-state-control";
import { PropertyList, SelectProperty, TextProperty } from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { RowActions } from "@/components/common/row-actions";
import { SearchField } from "@/components/common/search-field";
import { UnderlineNav } from "@/components/common/underline-nav";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Surface } from "@/components/ui/surface";
import { useRowFocusRecovery } from "@/hooks/use-row-focus-recovery";
import { useSaveError } from "@/hooks/use-save-error";
import { apiErrorText } from "@/lib/api-error-text";
import { capabilityTitle, filterCapabilityGroups } from "@/lib/capability-presentation";
import { useLocale } from "@/lib/i18n";
import type { PermissionState, RoleSeedDiff, RoleSummary, UserListItem } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { AddFromRoleDialog, rolesWithPeople } from "./add-from-role-dialog";
import { GrantRulesPanel } from "./grant-rules-panel";
import { deletingRoleIsReversible, userDisplayName } from "./helpers";
import type { RoleDetailsPatch } from "./use-roles";

type CapabilityStateMap = Record<string, PermissionState>;

function toStateMap(role: RoleSummary): CapabilityStateMap {
  const map: CapabilityStateMap = {};
  for (const { capability, state } of role.capabilities) map[capability] = state;
  return map;
}

/** H8: edits go to the parent, which owns the roles; only in-progress edits live here. */
export function RoleEditor({
  role,
  roles,
  users,
  onSaveDetails,
  onSaveCapabilities,
  onAddMember,
  onAddFromRole,
  onRemoveMember,
  onRemoveMembers,
  onDelete,
  searchUsers,
  loadSeedDiff,
  onResetToDefault,
}: {
  role: RoleSummary;
  roles: RoleSummary[];
  users: Map<number, UserListItem>;
  /** Rejects on failure; the panel reports it. */
  onSaveDetails: (patch: Partial<RoleDetailsPatch>) => Promise<void>;
  onSaveCapabilities: (
    capabilities: { capability: string; state: PermissionState }[],
  ) => Promise<void>;
  onAddMember: (userId: number, user?: UserListItem) => Promise<void>;
  /** Gives this role to everyone who has another one; false when it failed. */
  onAddFromRole: (sourceRoleId: number) => Promise<boolean>;
  onRemoveMember: (userId: number) => Promise<void>;
  /** H8 */
  onRemoveMembers: (userIds: number[]) => Promise<void>;
  onDelete: () => Promise<void>;
  searchUsers: (query: string) => Promise<UserOption[]>;
  /** H8: only meaningful when role.isSeeded. */
  loadSeedDiff: () => Promise<RoleSeedDiff>;
  onResetToDefault: () => Promise<void>;
}) {
  const { t } = useLocale();
  const { tab, hrefFor } = useUrlTab({
    values: ["capabilities", "members", "grantRules"] as const,
    defaultValue: "capabilities",
    aliases: { display: "capabilities", overview: "capabilities", advanced: "capabilities" },
  });

  // H8: mirrors the server's assertNotProtectedRole lockout.
  const isProtected = role.isProtected;

  const [caps, setCaps] = useState<CapabilityStateMap>(() => toStateMap(role));
  useEffect(() => {
    setCaps(toStateMap(role));
  }, [role]);
  const [savingCaps, setSavingCaps] = useState(false);
  const { saveError, failSave, clearSaveError } = useSaveError(caps);
  const [capQuery, setCapQuery] = useState("");
  const capsDirty = JSON.stringify(caps) !== JSON.stringify(toStateMap(role));

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // H8: `role` is a new object after every capability save, so the drift banner is re-checked.
  const [seedDiff, setSeedDiff] = useState<RoleSeedDiff | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const readSeedDiff = useEffectEvent(loadSeedDiff);
  useEffect(() => {
    let active = true;
    if (!role.isSeeded) {
      setSeedDiff(null);
      return;
    }
    readSeedDiff()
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

  /** H8 */
  function inheritedFrom(cap: string): string | undefined {
    const deciding = lowerRoles.flatMap((r) => {
      const state = r.capabilities.find((c) => c.capability === cap)?.state;
      if (state !== "allow" && state !== "deny") return [];
      const key = state === "allow" ? "capabilityInheritAllows" : "capabilityInheritDenies";
      return [t(key, { role: r.name })];
    });
    if (deciding.length === 0) return undefined;
    return t("capabilityInheritedFrom", { sources: deciding.join(", ") });
  }

  async function submitCaps() {
    setSavingCaps(true);
    clearSaveError();
    try {
      await onSaveCapabilities(
        Object.entries(caps).map(([capability, state]) => ({ capability, state })),
      );
    } catch (err) {
      failSave(apiErrorText(err, t, t("couldNotSaveCapabilities")));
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
            art="search"
            title={t("noResultsLabel")}
            action={
              <Button variant="outline" onClick={() => setCapQuery("")}>
                {t("clearSearch")}
              </Button>
            }
          />
        ) : (
          <div className="divide-border divide-y border-y">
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
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submitCaps();
            }}
          >
            <ContextualSaveBar
              dirty={capsDirty}
              pending={savingCaps}
              error={saveError}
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
      roles={roles}
      onAddFromRole={onAddFromRole}
      onRemove={onRemoveMember}
      onRemoveMany={onRemoveMembers}
      search={searchUsers}
    />
  );

  // H8: a protected role can never be a rule's target.
  const grantRulesSection = <GrantRulesPanel scopedRole={role} disabled={isProtected} />;

  const deleteModal = (
    <AlertModal
      open={deleteOpen}
      onOpenChange={setDeleteOpen}
      title={t("deleteRoleQuestionInline", { name: role.name })}
      description={t("deleteRoleAccessDesc")}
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
      warning
      pending={resetting}
      onConfirm={confirmReset}
    >
      {seedDiff && seedDiff.diff.length > 0 && (
        <Surface padding="none" className="relative max-h-64 overflow-y-auto text-sm">
          <ul className="divide-y">
            {seedDiff.diff.map((entry) => (
              <li
                key={entry.capability}
                className="flex flex-wrap items-center justify-between gap-2 px-(--inset-compact) py-2"
              >
                <span className="text-sm">{capabilityTitle(entry.capability, t)}</span>
                <span className="shrink-0 type-meta">
                  {t(permissionStateMessageKey(entry.current))} →{" "}
                  {t(permissionStateMessageKey(entry.default))}
                </span>
              </li>
            ))}
          </ul>
        </Surface>
      )}
    </AlertModal>
  );

  const yesNo = [
    { value: "yes", label: t("booleanYes") },
    { value: "no", label: t("booleanNo") },
  ];

  return (
    <RecordLayout
      startsWithText={isProtected}
      header={
        <PageHeader
          context={<BackLink href="/permissions" label={t("rolesTitle")} />}
          title={role.name}
          meta={isProtected ? <KeyFacts>{t("systemRoleBadge")}</KeyFacts> : undefined}
          secondaryActions={
            isProtected ? undefined : (
              <MoreMenu>
                <DropdownMenuItem
                  variant="destructive"
                  disabled={deleting}
                  onSelect={() =>
                    deletingRoleIsReversible(role) ? void confirmDelete() : setDeleteOpen(true)
                  }
                >
                  <TrashIcon aria-hidden="true" />
                  {t("deleteRole")}
                </DropdownMenuItem>
              </MoreMenu>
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
            required
            onSave={(name) => onSaveDetails({ name })}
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
  inheritedFrom?: (cap: string) => string | undefined;
  disabled: boolean;
  onChange: (cap: string, state: PermissionState) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        trailing={
          <InfoHint label={t("capabilityStateInherit")}>{t("capabilityInheritRule")}</InfoHint>
        }
      >
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent className="divide-border divide-y border-t border-border">
        {capabilities.map((cap) => {
          const state = caps[cap] ?? "inherit";
          const source = state === "inherit" ? inheritedFrom?.(cap) : undefined;
          return (
            <div
              key={cap}
              className="list-row flex min-h-12 items-center justify-between gap-3 py-2 sm:flex-wrap"
            >
              <div className="min-w-0 flex-1 sm:basis-60">
                <p className="type-label text-pretty">{capabilityTitle(cap, t)}</p>
                {source && <p className="text-pretty type-meta">{source}</p>}
              </div>
              <PermissionStateControl
                label={capabilityTitle(cap, t)}
                state={state}
                disabled={disabled}
                onChange={(next) => onChange(cap, next)}
              />
            </div>
          );
        })}
      </CollapsibleContent>
    </Collapsible>
  );
}

function MembersPanel({
  role,
  users,
  disabled,
  onAdd,
  roles,
  onAddFromRole,
  onRemove,
  onRemoveMany,
  search,
}: {
  role: RoleSummary;
  users: Map<number, UserListItem>;
  disabled: boolean;
  onAdd: (userId: number, user?: UserListItem) => Promise<void>;
  roles: RoleSummary[];
  onAddFromRole: (sourceRoleId: number) => Promise<boolean>;
  onRemove: (userId: number) => Promise<void>;
  onRemoveMany: (userIds: number[]) => Promise<void>;
  search: (query: string) => Promise<UserOption[]>;
}) {
  const { t } = useLocale();
  const [pickedId, setPickedId] = useState("");
  const [pickedUser, setPickedUser] = useState<UserListItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingFromRole, setAddingFromRole] = useState(false);
  const [missing, setMissing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkRemoving, setBulkRemoving] = useState(false);

  const existingSet = useMemo(() => new Set(role.memberIds), [role.memberIds]);
  const searchExcludingMembers = useMemo(
    () => async (query: string) => (await search(query)).filter((u) => !existingSet.has(u.id)),
    [search, existingSet],
  );

  // Members can be removed elsewhere while selected.
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => existingSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [existingSet]);

  async function handleAdd() {
    if (!pickedId) return setMissing(true);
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

  const listRef = useRef<HTMLDivElement>(null);
  useRowFocusRecovery(listRef, role.memberIds.map(String), true);

  const allSelected =
    role.memberIds.length > 0 && role.memberIds.every((id) => selectedIds.has(id));

  return (
    <div ref={listRef} className="space-y-3">
      <SelectionStatus count={selectedIds.size} />
      {disabled && (
        <p className="text-muted-foreground text-sm text-pretty">{t("superadminLockedDesc")}</p>
      )}
      {!disabled && (
        <div className="flex max-w-3xl flex-wrap items-start gap-2">
          <div className="min-w-56 flex-1 space-y-1">
            <UserPicker
              value={pickedId}
              onChange={(value, user) => {
                setPickedId(value);
                setPickedUser((user as UserListItem | null) ?? null);
                setMissing(false);
              }}
              search={searchExcludingMembers}
              className="w-full"
              aria-invalid={missing || undefined}
              aria-describedby={missing ? "add-role-member-error" : undefined}
            />
            {missing && <FieldError id="add-role-member-error">{t("fieldRequired")}</FieldError>}
          </div>
          <Button onClick={handleAdd} loading={adding}>
            <UserPlusIcon aria-hidden="true" /> {t("addMemberLabel")}
          </Button>
          {rolesWithPeople(roles, role).length > 0 && (
            <Button variant="outline" onClick={() => setAddingFromRole(true)}>
              <UsersThreeIcon aria-hidden="true" /> {t("addFromRole")}
            </Button>
          )}
          <AddFromRoleDialog
            role={role}
            roles={roles}
            users={users}
            open={addingFromRole}
            onOpenChange={setAddingFromRole}
            onAdd={onAddFromRole}
          />
        </div>
      )}
      {role.memberIds.length === 0 ? (
        <EmptyState art="contacts" inline title={t("noMembersYetPeriod")} />
      ) : (
        <ul
          data-rows=""
          aria-label={t("membersLabel")}
          className="divide-border divide-y border-y border-border"
        >
          {!disabled && role.memberIds.length > 1 && (
            <li className="flex min-h-10 items-center justify-between gap-3 pl-1">
              <span className="flex items-center gap-3">
                <Checkbox
                  checked={allSelected || (selectedIds.size > 0 && "indeterminate")}
                  onCheckedChange={(checked) =>
                    setSelectedIds(checked === true ? new Set(role.memberIds) : new Set())
                  }
                  aria-label={t("selectAll")}
                />
                {selectedIds.size > 0 && (
                  <span aria-hidden="true" className="type-meta">
                    {t("selectedCount", { count: selectedIds.size })}
                  </span>
                )}
              </span>
              {selectedIds.size > 0 && (
                <Button variant="outline" onClick={handleBulkRemove} loading={bulkRemoving}>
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
            const name = user ? userDisplayName(user, t) : t("userNumberFallback", { id });
            return (
              <li
                key={id}
                data-row=""
                data-state={selectedIds.has(id) ? "selected" : undefined}
                className="flex min-h-14 items-center justify-between gap-3 py-2 pl-1 data-[state=selected]:bg-accent"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {!disabled && (
                    <Checkbox
                      checked={selectedIds.has(id)}
                      onCheckedChange={(checked) => toggleOne(id, Boolean(checked))}
                      aria-label={t("selectRowNamed", { name })}
                    />
                  )}
                  <div className="min-w-0">
                    <Link
                      href={`/users/${id}`}
                      className="block truncate type-label hover:underline"
                    >
                      {name}
                    </Link>
                    {user?.email && <p className="truncate type-meta">{user.email}</p>}
                  </div>
                </div>
                {!disabled && (
                  <RowActions
                    menuLabel={t("rowActionsAria", { name })}
                    actions={[
                      {
                        id: "remove",
                        label: t("toastRemoveRole"),
                        icon: <TrashIcon aria-hidden="true" />,
                        destructive: true,
                        onSelect: () => void onRemove(id),
                      },
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
