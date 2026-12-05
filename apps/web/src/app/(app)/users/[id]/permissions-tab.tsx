"use client";

// Assigned roles and effective capabilities (H8), plus sponsor/enterprise
// memberships (H43).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ShieldIcon } from "@phosphor-icons/react/dist/csr/Shield";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { IconButton } from "@/components/common/icon-button";
import { MultiSelect } from "@/components/common/multi-select";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useRoles } from "@/hooks/use-roles";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { capabilityDescription, prettifyCapability } from "@/lib/capability-presentation";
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
  const [busy, setBusy] = useState(false);

  const assignedIds = new Set(user.roles.map((r) => r.id));
  const addable = allRoles.filter((r) => !assignedIds.has(r.id));

  async function addRoles() {
    if (roleIdsToAdd.length === 0) return;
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
    <div className="space-y-6">
      <SectionCard
        title={t("rolesTitle")}
        action={
          canManage && addable.length > 0 ? (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
              <div className="min-w-52 flex-1 sm:w-64 sm:flex-none">
                <MultiSelect
                  options={addable.map((role) => ({ value: String(role.id), label: role.name }))}
                  value={roleIdsToAdd}
                  onChange={setRoleIdsToAdd}
                  disabled={busy}
                  placeholder={t("addRolePlaceholder")}
                  searchPlaceholder={t("searchRolesPlaceholder")}
                  emptyText={t("noRolesYet")}
                />
              </div>
              <Button
                size="sm"
                onClick={addRoles}
                disabled={busy || roleIdsToAdd.length === 0}
                loading={busy}
              >
                {t("addRoles")}
              </Button>
            </div>
          ) : undefined
        }
      >
        {rolesError != null && (
          <ContextualError
            className="mb-3"
            message={t("couldNotLoadRoles")}
            onRetry={reloadRoles}
          />
        )}
        {user.roles.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noRolesForUser")}</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {user.roles.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <Link
                  href={`/permissions/${r.id}`}
                  className="inline-flex min-h-(--target-min) items-center gap-1.5 text-sm hover:underline"
                >
                  <ShieldIcon aria-hidden="true" className="size-3" />
                  {r.name}
                </Link>
                {canManage && (
                  <IconButton
                    variant="ghost"
                    size="icon-xs"
                    loading={busy}
                    onClick={() => removeRole(r.id)}
                    className="text-muted-foreground"
                    label={t("removeRoleAria", { name: r.name })}
                  >
                    <XIcon aria-hidden="true" className="size-3" />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title={t("effectiveCapabilities")}>
        {user.capabilities.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noCapabilities")}</p>
        ) : (
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {user.capabilities.map((c) => (
              <li key={c}>{capabilityDescription(c, t) || prettifyCapability(c, t)}</li>
            ))}
          </ul>
        )}
      </SectionCard>
      <EnterpriseMemberships userId={user.id} onChanged={onChanged} />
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
  useLiveReload(sponsorScope, [EVENTS.DOMAIN_CHANGED], memberships.reload, { enabled: canManage });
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
      loadMemberships();
      await onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddEnterprise")), t("toastJoinCompany"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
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
          message={t("couldNotLoadEnterprises")}
          onRetry={() => loadDirectory()}
        />
      )}
      {membershipsFailed ? (
        <ContextualError
          message={apiErrorText(membershipsFailed, t, t("couldNotLoadEnterprises"))}
          onRetry={loadMemberships}
        />
      ) : enterprises === null ? (
        <Spinner className="size-4" />
      ) : enterprises.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("noEnterpriseAffiliations")}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {enterprises.map((e) => (
            <li key={e.id}>
              <Button asChild size="sm" variant="outline">
                <Link href={`/enterprises/${e.id}`}>{e.name}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
