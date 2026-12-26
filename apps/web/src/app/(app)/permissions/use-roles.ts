"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UserOption } from "@/components/common/user-picker";
import { useLiveReload } from "@/hooks/use-live-reload";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { invalidatePermissionsResources, PERMISSIONS_RESOURCES } from "@/lib/permissions-resources";
import { rolesApi } from "@/lib/roles-api";
import { readServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import type {
  PermissionState,
  RoleSummary,
  RoleTemplate,
  UserList,
  UserListItem,
} from "@/lib/types";
import { loadUserDirectory } from "@/lib/user-directory";

export type RoleDetailsPatch = { name: string; isVisible: boolean; eventAccess: boolean };

/** H8 */
export function useRoles() {
  const { t } = useLocale();
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [users, setUsers] = useState<Map<number, UserListItem>>(new Map());
  const [templates, setTemplates] = useState<RoleTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const loadGeneration = useRef(0);

  const mergeUsers = useCallback((list: UserListItem[]) => {
    setUsers((prev) => {
      const next = new Map(prev);
      for (const u of list) next.set(u.id, u);
      return next;
    });
  }, []);

  // H8: SSE echoes our own mutations; silent refreshes keep the list and its DndContext mounted.
  const load = useCallback(
    async (opts?: { silent?: boolean; force?: boolean }) => {
      const generation = ++loadGeneration.current;
      if (!opts?.silent) setLoading(true);
      setLoadError(null);
      if (opts?.force) invalidatePermissionsResources();
      const [rolesResult, templatesResult, usersResult] = await Promise.allSettled([
        readServerState(PERMISSIONS_RESOURCES.roles, (signal) => rolesApi.list(signal)),
        readServerState(PERMISSIONS_RESOURCES.templates, (signal) =>
          api.get<RoleTemplate[]>("/api/role-templates", { signal }),
        ),
        readServerState(PERMISSIONS_RESOURCES.users, (signal) => loadUserDirectory(signal)),
      ]);
      if (generation !== loadGeneration.current) return;
      if (rolesResult.status === "fulfilled") setRoles(rolesResult.value);
      else setLoadError(rolesResult.reason);
      if (templatesResult.status === "fulfilled") setTemplates(templatesResult.value);
      if (usersResult.status === "fulfilled") mergeUsers(usersResult.value.users);
      else setLoadError(usersResult.reason);
      setLoading(false);
    },
    [mergeUsers],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], () =>
    load({ silent: true, force: true }),
  );

  const applyRole = useCallback((updated: RoleSummary) => {
    setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }, []);

  async function create(values: {
    name: string;
    position: number;
    isVisible: boolean;
    eventAccess: boolean;
    templateKey?: string;
  }) {
    const role = await rolesApi.create(values);
    setRoles((prev) => [...prev, role]);
    return role;
  }

  async function reorder(roleId: number, newPosition: number) {
    const before = roles;
    setRoles((prev) => prev.map((r) => (r.id === roleId ? { ...r, position: newPosition } : r)));
    try {
      applyRole(await rolesApi.move(roleId, newPosition));
    } catch (err) {
      setRoles(before);
      toast.error(apiErrorText(err, t, t("couldNotMoveRole")), t("toastMoveRole"));
    }
  }

  async function saveDetails(role: RoleSummary, patch: Partial<RoleDetailsPatch>) {
    applyRole(
      await rolesApi.update(role.id, {
        name: role.name,
        isVisible: role.isVisible,
        eventAccess: role.eventAccess,
        ...patch,
      }),
    );
  }

  async function saveCapabilities(
    roleId: number,
    capabilities: { capability: string; state: PermissionState }[],
  ) {
    applyRole(await rolesApi.setCapabilities(roleId, capabilities));
    toast.success(t("capabilitiesSaved"), { compactTitle: t("toastSavePermissions") });
  }

  async function addMember(roleId: number, userId: number, user?: UserListItem) {
    try {
      const r = await rolesApi.addMember(roleId, userId);
      if (user) mergeUsers([user]);
      applyRole(r);
      toast.success(t("memberAdded"), { compactTitle: t("toastAssignRole") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddMemberRole")), t("toastAssignRole"));
    }
  }

  async function addFromRole(roleId: number, sourceRoleId: number) {
    try {
      const { role, added } = await rolesApi.addMembersFromRole(roleId, sourceRoleId);
      applyRole(role);
      toast.success(
        added === 0
          ? t("addFromRoleNobody")
          : added === 1
            ? t("membersAddedOne", { count: added })
            : t("membersAddedOther", { count: added }),
        { compactTitle: t("toastAssignRole") },
      );
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddMemberRole")), t("toastAssignRole"));
      return false;
    }
  }

  async function removeMember(roleId: number, userId: number) {
    try {
      applyRole(await rolesApi.removeMember(roleId, userId));
      toast.success(t("roleRemoved"), { compactTitle: t("toastRemoveRole") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveMemberRole")), t("toastRemoveRole"));
    }
  }

  // H8: each single-user DELETE is authorized and serialized on the role row server-side; one
  // re-read picks up the final memberIds in any completion order.
  async function removeMembers(roleId: number, userIds: number[]) {
    const results = await Promise.allSettled(
      userIds.map((userId) => rolesApi.removeMember(roleId, userId)),
    );
    invalidatePermissionsResources();
    await rolesApi.get(roleId).then(applyRole, () => load({ silent: true, force: true }));
    const failedCount = results.filter((r) => r.status === "rejected").length;
    const succeededCount = userIds.length - failedCount;
    if (succeededCount > 0) {
      toast.success(
        succeededCount === 1
          ? t("membersRemovedOne", { count: succeededCount })
          : t("membersRemovedOther", { count: succeededCount }),
        { compactTitle: t("toastRemoveRole") },
      );
    }
    if (failedCount > 0) {
      toast.error(
        failedCount === 1
          ? t("someMembersFailedToRemoveOne", { count: failedCount })
          : t("someMembersFailedToRemoveOther", { count: failedCount }),
        t("toastRemoveRole"),
      );
    }
  }

  async function resetToDefault(roleId: number) {
    try {
      applyRole(await rolesApi.reset(roleId));
      toast.success(t("resetToDefaultDone"), { compactTitle: t("toastResetRole") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotResetRole")), t("toastResetRole"));
    }
  }

  async function remove(roleId: number) {
    await rolesApi.remove(roleId);
    setRoles((prev) => prev.filter((r) => r.id !== roleId));
  }

  const searchUsers = useMemo(
    () =>
      async (query: string): Promise<UserOption[]> => {
        const result = await api.get<UserList>("/api/users", {
          query: { q: query || undefined, limit: 20 },
        });
        return result.users;
      },
    [],
  );

  return {
    roles,
    users,
    templates,
    loading,
    loadError,
    load,
    create,
    reorder,
    saveDetails,
    saveCapabilities,
    addMember,
    addFromRole,
    removeMember,
    removeMembers,
    resetToDefault,
    remove,
    searchUsers,
  };
}
