"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { LockIcon } from "@phosphor-icons/react/dist/csr/Lock";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { DrilldownBackButton } from "@/components/common/drilldown-back-button";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageSection } from "@/components/common/page-section";
import { PageTitle } from "@/components/common/page-title";
import {
  PermissionStateControl,
  permissionStateMessageKey,
} from "@/components/common/permission-state-control";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { TabBar } from "@/components/common/tab-bar";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { capabilityTitle, filterCapabilityGroups } from "@/lib/capability-presentation";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PermissionState, RoleSeedDiff, RoleSummary, UserListItem } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { cn } from "@/lib/utils";
import { GrantRulesPanel } from "./grant-rules-panel";
import { userDisplayName } from "./helpers";

const detailsSchema = (t: Translate) =>
  z.object({
    name: z.string().min(1, t("required")).max(200),
    isVisible: z.boolean(),
    eventAccess: z.boolean(),
  });
type DetailsValues = z.infer<ReturnType<typeof detailsSchema>>;

type CapabilityStateMap = Record<string, PermissionState>;

function toStateMap(role: RoleSummary): CapabilityStateMap {
  const map: CapabilityStateMap = {};
  for (const { capability, state } of role.capabilities) map[capability] = state;
  return map;
}

/**
 * The right-hand editor panel of the multi-role hierarchy's master-detail roles page
 * (H8): Display / Permissions / Manage members tabs for one selected role.
 * Every save calls back into the parent, which owns the roles list and
 * re-syncs this role in place — this component holds only in-progress edits.
 *
 * Below the `md` breakpoint (`mobile`), the same state/hooks instead drive a
 * drill-down presentation (role screen → Permissions/Members sub-screens via
 * `tab`, back via `onBack`) matching this page's narrow-viewport layout —
 * see `page.tsx`. Nothing here forks state per layout: `tab` already comes
 * from the URL (`useUrlTab`), so switching screens on mobile is the same
 * re-render as switching tabs on desktop, and in-progress edits (e.g. an
 * unsaved capability toggle) survive navigating between them.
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
  mobile,
  onBack,
  headerActions,
}: {
  role: RoleSummary;
  /** The whole hierarchy, to show what an inherited capability depends on. */
  roles: RoleSummary[];
  users: Map<number, UserListItem>;
  onSaveDetails: (values: DetailsValues) => Promise<void>;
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
  /** Narrow-viewport drill-down presentation instead of the tabbed master-detail one. */
  mobile?: boolean;
  /** Mobile only: returns to the roles list screen. */
  onBack?: () => void;
  /** List-level actions rendered beside the selected role on wide screens. */
  headerActions?: React.ReactNode;
}) {
  const { t } = useLocale();
  const { tab, setTab } = useUrlTab({
    values: ["display", "capabilities", "members", "grantRules"] as const,
    defaultValue: "display",
    aliases: { overview: "display", advanced: "display" },
  });

  // H8: is_protected is the real, DB-enforced lockout (assertNotProtectedRole,
  // role-authority.ts) — every control this UI disables mirrors exactly what
  // the server refuses. system:superadmin is the only role that carries this
  // flag today, but the check is generic for any future protected role.
  const isProtected = role.isProtected;

  const schema = detailsSchema(t);
  const form = useForm<DetailsValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      name: role.name,
      isVisible: role.isVisible,
      eventAccess: role.eventAccess,
    },
  });
  const { reset } = form;
  useEffect(() => {
    reset({ name: role.name, isVisible: role.isVisible, eventAccess: role.eventAccess });
  }, [role, reset]);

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
  function inheritedFrom(cap: string): string {
    const sources = lowerRoles
      .flatMap((r) => {
        const state = r.capabilities.find((c) => c.capability === cap)?.state;
        if (state !== "allow" && state !== "deny") return [];
        const key = state === "allow" ? "capabilityInheritAllows" : "capabilityInheritDenies";
        return [t(key, { role: r.name })];
      })
      .join(", ");
    return sources && t("capabilityInheritedFrom", { sources });
  }

  async function submitDetails(values: DetailsValues) {
    await onSaveDetails(values);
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

  const roleHeader = (
    <div className="flex flex-wrap items-center gap-2">
      <PageTitle title={role.name} />
      <h1 className="type-page-title text-balance">{role.name}</h1>
      {isProtected && (
        <StatusBadge
          icon={<LockIcon aria-hidden="true" />}
          className="text-muted-foreground font-normal"
        >
          {t("systemRoleBadge")}
        </StatusBadge>
      )}
    </div>
  );

  const displaySection = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submitDetails)}>
        <PageSection prominent title={t("roleDetailsTitle")}>
          {isProtected && (
            <p className="text-sm text-muted-foreground text-pretty">{t("superadminLockedDesc")}</p>
          )}
          <div className="space-y-(--space-within-section) pt-2">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("name")}</FormLabel>
                  <FormControl>
                    <Input {...field} disabled={isProtected} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isVisible"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-2 space-y-0">
                  <FormLabel className="font-normal">{t("isVisibleLabel")}</FormLabel>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={isProtected}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="eventAccess"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-2 space-y-0">
                  <FormLabel className="font-normal">{t("roleEventAccessLabel")}</FormLabel>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={isProtected}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
          {!isProtected && (
            <div className="flex justify-end pt-4">
              <SubmitButton pending={form.formState.isSubmitting}>{t("saveChanges")}</SubmitButton>
            </div>
          )}
        </PageSection>
      </form>
    </Form>
  );

  const dangerZoneSection = (
    <PageSection
      prominent
      title={t("dangerZoneTitle")}
      action={
        !isProtected ? (
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            {t("deleteRole")}
          </Button>
        ) : undefined
      }
    >
      <p className="text-sm text-muted-foreground text-pretty">
        {isProtected ? t("superadminLockedDesc") : t("deletingRoleRemovesDesc")}
      </p>
      {!isProtected && (
        <p className="text-muted-foreground text-sm">{t("cannotBeUndoneMembersLoseRole")}</p>
      )}
    </PageSection>
  );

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
      {/* No title here — the "Capabilities" tab label / nav row already names this panel (H8). */}
      <Surface padding="none" className="overflow-hidden">
        <p className="text-muted-foreground px-4 pt-4 text-sm text-pretty sm:px-5 sm:pt-5">
          {isProtected ? t("superadminLockedDesc") : t("capabilitiesChangeDesc")}
        </p>
        {!isProtected && (
          <p className="text-muted-foreground border-b px-4 py-3 text-sm text-pretty">
            {t("capabilityInheritRule")}
          </p>
        )}
        <div className="relative border-b p-4">
          <MagnifyingGlassIcon
            aria-hidden="true"
            className="text-muted-foreground absolute top-1/2 left-7 size-4 -translate-y-1/2"
          />
          <Input
            value={capQuery}
            onChange={(e) => setCapQuery(e.target.value)}
            placeholder={t("searchCapabilitiesPlaceholder")}
            aria-label={t("searchCapabilitiesPlaceholder")}
            className="pl-8"
          />
        </div>
        {groups.length === 0 ? (
          <EmptyState
            title={t("noResultsLabel")}
            action={
              <Button variant="outline" onClick={() => setCapQuery("")}>
                {t("clearSearch")}
              </Button>
            }
          />
        ) : (
          <div className="divide-border divide-y">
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
          <div className="flex justify-end px-4 pb-4 sm:px-5 sm:pb-5">
            <Button onClick={submitCaps} disabled={!capsDirty || savingCaps} loading={savingCaps}>
              {t("saveCapabilities")}
            </Button>
          </div>
        )}
      </Surface>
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
        <ul className="divide-border max-h-64 divide-y overflow-y-auto rounded-md border text-sm">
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

  if (mobile) {
    if (tab === "capabilities") {
      return (
        <div className="space-y-4">
          <DrilldownBackButton label={role.name} onClick={() => setTab("display")} />
          {capabilitiesSection}
          {resetModal}
        </div>
      );
    }
    if (tab === "members") {
      return (
        <div className="space-y-4">
          <DrilldownBackButton label={role.name} onClick={() => setTab("display")} />
          {membersSection}
        </div>
      );
    }
    if (tab === "grantRules") {
      return (
        <div className="space-y-4">
          <DrilldownBackButton label={role.name} onClick={() => setTab("display")} />
          {grantRulesSection}
        </div>
      );
    }
    return (
      <div className="space-y-6">
        <DrilldownBackButton label={t("backToRoles")} onClick={() => onBack?.()} />
        {roleHeader}
        {displaySection}
        <Surface padding="none" className="overflow-hidden">
          <div className="divide-border divide-y">
            <RoleNavRow label={t("capabilitiesLabel")} onClick={() => setTab("capabilities")} />
            <RoleNavRow label={t("membersTitle")} onClick={() => setTab("members")} />
            <RoleNavRow label={t("grantRulesTitle")} onClick={() => setTab("grantRules")} />
          </div>
        </Surface>
        {dangerZoneSection}
        {deleteModal}
      </div>
    );
  }

  return (
    <div>
      <Tabs value={tab} onValueChange={setTab} className="gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {roleHeader}
          {headerActions && <ActionGroup className="justify-end">{headerActions}</ActionGroup>}
        </div>
        <TabBar aria-label={t("roleSections")}>
          <TabsTrigger value="display">{t("displayTab")}</TabsTrigger>
          <TabsTrigger value="capabilities">{t("capabilitiesLabel")}</TabsTrigger>
          <TabsTrigger value="members">{t("membersTitle")}</TabsTrigger>
          <TabsTrigger value="grantRules">{t("grantRulesTitle")}</TabsTrigger>
        </TabBar>

        <TabsContent value="display" className="space-y-6">
          {displaySection}
          {dangerZoneSection}
        </TabsContent>

        <TabsContent value="capabilities" className="space-y-4">
          {capabilitiesSection}
        </TabsContent>

        <TabsContent value="members">{membersSection}</TabsContent>

        <TabsContent value="grantRules" className="space-y-4">
          {grantRulesSection}
        </TabsContent>
      </Tabs>

      {deleteModal}
      {resetModal}
    </div>
  );
}

/** A plain navigation row (name + chevron) into a mobile drill-down sub-screen. */
function RoleNavRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="button-interaction hover:bg-muted/50 flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium"
    >
      {label}
      <CaretRightIcon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
    </button>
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
  inheritedFrom?: (cap: string) => string;
  disabled: boolean;
  onChange: (cap: string, state: PermissionState) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="button-interaction hover:bg-muted/50 flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
        >
          <span className="type-label text-muted-foreground">{label}</span>
          <CaretDownIcon
            aria-hidden
            className={cn(
              "text-muted-foreground size-4 transition-transform",
              open && "rotate-180",
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="divide-border divide-y border-t">
        {capabilities.map((cap) => {
          const state = caps[cap] ?? "inherit";
          const source = state === "inherit" ? inheritedFrom?.(cap) : undefined;
          return (
            <div key={cap} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm font-medium text-pretty">{capabilityTitle(cap, t)}</p>
                {source && <p className="text-muted-foreground text-xs text-pretty">{source}</p>}
              </div>
              <PermissionStateControl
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
    // No title here — the "Members" tab label above already names this panel (H8).
    <Surface padding="none" className="overflow-hidden">
      {disabled && (
        <p className="text-muted-foreground px-4 pt-4 text-sm text-pretty sm:px-5 sm:pt-5">
          {t("superadminLockedDesc")}
        </p>
      )}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2 border-b p-4">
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
        <EmptyState inline title={t("noMembersYetPeriod")} />
      ) : (
        <ul className="divide-border divide-y">
          {!disabled && role.memberIds.length > 1 && (
            <li className="flex items-center justify-between gap-3 px-4 py-2">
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
              <li key={id} className="flex items-center justify-between gap-3 px-4 py-3">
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
                      className="block truncate text-sm font-medium hover:underline"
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
    </Surface>
  );
}
