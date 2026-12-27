"use client";

import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";

// H8, H43

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ShieldIcon } from "@phosphor-icons/react/dist/csr/Shield";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { MultiSelect } from "@/components/common/multi-select";
import { PageSection } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useRoles } from "@/hooks/use-roles";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  capabilityTitle,
  filterCapabilityGroups,
  roleSummary,
} from "@/lib/capability-presentation";
import { useLocale } from "@/lib/i18n";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { rolesApi } from "@/lib/roles-api";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary, UserDetail } from "@/lib/types";

export function PermissionsTab({ user, onChanged }: { user: UserDetail; onChanged: () => void }) {
  const { t } = useLocale();
  const canManage = useCan(CAPABILITIES.PERMISSIONS_MANAGE);
  const {
    roles: allRoles,
    error: rolesError,
    reload: reloadRoles,
  } = useRoles({ enabled: canManage });
  const [roleIdsToAdd, setRoleIdsToAdd] = useState<string[]>([]);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const assignedIds = new Set(user.roles.map((r) => r.id));
  const addable = allRoles.filter((r) => !assignedIds.has(r.id));

  async function addRoles() {
    if (roleIdsToAdd.length === 0) return setMissing(true);
    setBusy(true);
    const added: string[] = [];
    try {
      for (const roleId of roleIdsToAdd) {
        await rolesApi.addMember(Number(roleId), user.id);
        added.push(roleId);
      }
      toast.success(t("rolesAdded"), { compactTitle: t("toastAssignRole") });
      setRoleIdsToAdd([]);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddRole")), t("toastAssignRole"));
    } finally {
      if (added.length > 0) {
        setRoleIdsToAdd((current) => current.filter((roleId) => !added.includes(roleId)));
        onChanged();
      }
      setBusy(false);
    }
  }

  async function removeRole(roleId: number) {
    setBusy(true);
    try {
      await rolesApi.removeMember(roleId, user.id);
      toast.success(t("roleRemoved"), { compactTitle: t("toastRemoveRole") });
      onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveRole")), t("toastRemoveRole"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-(--page-section-gap)">
      <PageSection
        prominent
        title={t("rolesTitle")}
        action={
          canManage && addable.length > 0 ? (
            <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto sm:flex-nowrap">
              <div className="min-w-52 flex-1 sm:w-64 sm:flex-none">
                <MultiSelect
                  options={addable.map((role) => ({
                    value: String(role.id),
                    label: role.name,
                    description: roleSummary(role.capabilities, t),
                  }))}
                  value={roleIdsToAdd}
                  onChange={(ids) => {
                    setRoleIdsToAdd(ids);
                    setMissing(false);
                  }}
                  aria-invalid={missing || undefined}
                  aria-describedby={missing ? "add-roles-error" : undefined}
                  disabled={busy}
                  placeholder={t("addRolePlaceholder")}
                  searchPlaceholder={t("searchRolesPlaceholder")}
                  emptyText={t("noRolesYet")}
                />
                {missing && (
                  <FieldError id="add-roles-error" className="mt-1">
                    {t("fieldRequired")}
                  </FieldError>
                )}
              </div>
              <Button variant="outline" onClick={addRoles} loading={busy}>
                {t("addRoles")}
              </Button>
            </div>
          ) : undefined
        }
      >
        {rolesError != null && (
          <ContextualError
            className="mb-3"
            message={apiErrorText(rolesError, t, t("couldNotLoadRoles"))}
            error={rolesError}
            onRetry={reloadRoles}
          />
        )}
        {user.roles.length === 0 ? (
          <EmptyState art="locked" inline title={t("noRolesForUser")} />
        ) : (
          <ul className="divide-y divide-border">
            {user.roles.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <Link
                  href={`/permissions/${r.id}`}
                  className="inline-flex min-h-(--target-min) items-center gap-(--space-related) text-sm hover:underline"
                >
                  <ShieldIcon aria-hidden="true" className="size-3" />
                  {r.name}
                </Link>
                {canManage && (
                  <RowActions
                    menuLabel={t("rowActionsAria", { name: r.name })}
                    actions={[
                      {
                        id: "remove",
                        label: t("toastRemoveRole"),
                        icon: <TrashIcon aria-hidden="true" />,
                        destructive: true,
                        loading: busy,
                        onSelect: () => void removeRole(r.id),
                      },
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </PageSection>

      <EnterpriseMemberships userId={user.id} onChanged={onChanged} />
      <PageSection prominent title={t("effectiveCapabilities")}>
        {user.capabilities.length === 0 ? (
          <EmptyState art="locked" inline title={t("noCapabilities")} />
        ) : (
          <div className="space-y-(--space-within-section)">
            {filterCapabilityGroups("", t).map((group) => {
              const held = group.capabilities.filter((c) => user.capabilities.includes(c));
              if (held.length === 0) return null;
              return (
                <div key={group.label} className="space-y-2">
                  <h3 className="type-subheading">{t(group.label)}</h3>
                  <ul className="grid gap-x-(--space-within-section) gap-y-2 text-sm sm:grid-cols-2">
                    {held.map((c) => (
                      <li key={c}>{capabilityTitle(c, t)}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </PageSection>
    </div>
  );
}

function EnterpriseMemberships({
  userId,
  onChanged,
}: {
  userId: number;
  onChanged: () => void | Promise<void>;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const sponsorScope = domainScope(SSE_TOPICS.SPONSORS);
  const memberships = useServerResource(["users", userId, "enterprises"], (signal) =>
    api.get<{ enterprises: { id: number; name: string }[] }>(`/api/users/${userId}/enterprises`, {
      signal,
    }),
  );
  const directory = useLiveQuery(
    (signal) =>
      fetchListResource<{ enterprises: EnterpriseSummary[] }>(enterprisesResource, signal),
    sponsorScope,
    [EVENTS.DOMAIN_CHANGED],
    { enabled: canManage, resourceKey: enterprisesResource.key },
  );
  useLiveReload(sponsorScope, [EVENTS.DOMAIN_CHANGED], memberships.refresh, { enabled: canManage });
  const enterprises = memberships.data?.enterprises ?? null;
  const allEnterprises = directory.data?.enterprises ?? [];
  const { error: membershipsFailed, reload: loadMemberships } = memberships;
  const { error: directoryFailed, refetch: loadDirectory } = directory;

  const memberIds = new Set((enterprises ?? []).map((e) => e.id));
  const addable = allEnterprises.filter((enterprise) => !memberIds.has(enterprise.id));

  async function addEnterprise(enterpriseId: string) {
    setBusy(true);
    try {
      await api.post(`/api/enterprises/${enterpriseId}/members`, { userId });
      toast.success(t("enterpriseAdded"), { compactTitle: t("toastJoinCompany") });
      void loadMemberships();
      await onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddEnterprise")), t("toastJoinCompany"));
    } finally {
      setBusy(false);
    }
  }

  async function removeEnterprise(enterpriseId: number) {
    setBusy(true);
    try {
      await api.delete(`/api/enterprises/${enterpriseId}/members/${userId}`);
      toast.success(t("enterpriseUnlinked"), { compactTitle: t("toastUnassignCompany") });
      void loadMemberships();
      await onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUnlinkEnterprise")), t("toastUnassignCompany"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageSection
      prominent
      title={t("enterprises")}
      action={
        canManage ? (
          <EntityCombobox
            className="w-56"
            options={addable}
            value=""
            onChange={addEnterprise}
            disabled={busy || addable.length === 0}
            getId={(enterprise) => enterprise.id}
            getLabel={(enterprise) => enterprise.name}
            placeholder={
              addable.length > 0 ? t("addEnterprisePlaceholder") : t("noEnterprisesToAdd")
            }
          />
        ) : undefined
      }
    >
      {Boolean(directoryFailed) && (
        <ContextualError
          className="mb-3"
          message={apiErrorText(directoryFailed, t, t("couldNotLoadEnterprises"))}
          error={directoryFailed}
          onRetry={() => loadDirectory()}
        />
      )}
      {membershipsFailed ? (
        <LoadFailure
          title={t("couldNotLoadEnterprises")}
          error={membershipsFailed}
          onRetry={loadMemberships}
        />
      ) : enterprises === null ? (
        <SkeletonRegion>
          <SkeletonRows rows={2} compact />
        </SkeletonRegion>
      ) : enterprises.length === 0 ? (
        <EmptyState art="stand" inline title={t("noEnterpriseAffiliations")} />
      ) : (
        <ul className="divide-y divide-border">
          {enterprises.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-2">
              <Link
                href={`/enterprises/${e.id}`}
                className="inline-flex min-h-(--target-min) items-center text-sm hover:underline"
              >
                {e.name}
              </Link>
              {canManage && (
                <RowActions
                  menuLabel={t("rowActionsAria", { name: e.name })}
                  actions={[
                    {
                      id: "remove",
                      label: t("toastUnassignCompany"),
                      icon: <TrashIcon aria-hidden="true" />,
                      destructive: true,
                      loading: busy,
                      onSelect: () => void removeEnterprise(e.id),
                    },
                  ]}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </PageSection>
  );
}
