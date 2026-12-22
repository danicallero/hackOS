"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams, useRouter } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { rolesApi } from "@/lib/roles-api";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { deletingRoleIsReversible } from "../helpers";
import { RoleEditor } from "../role-editor";
import { useRoles } from "../use-roles";

/** H8 */
export default function RolePage() {
  const canManage = useCan(CAPABILITIES.PERMISSIONS_MANAGE);
  const { t } = useLocale();
  if (!canManage) return <AccessDenied ask={t("noPermissionsAccessDesc")} />;
  return <RoleRecord />;
}

function RoleRecord() {
  const { t } = useLocale();
  const router = useRouter();
  const roleId = Number(useParams<{ roleId: string }>().roleId);
  const data = useRoles();
  const role = data.roles.find((r) => r.id === roleId);

  async function restore(id: number) {
    try {
      await rolesApi.restore(id);
      toast.success(t("roleRestored"), { compactTitle: t("toastRestoreRole") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRestoreRole")), t("toastRestoreRole"));
    }
  }

  if (data.loading) return <SkeletonRecord />;
  if (data.loadError)
    return (
      <PageState
        title={t("rolesTitle")}
        description={apiErrorText(data.loadError, t, t("couldNotLoadRoles"))}
        error={data.loadError}
        onRetry={() => void data.load()}
      />
    );
  if (!role) return <PageState art="lost" title={t("roleNotFound")} />;

  return (
    <RoleEditor
      key={role.id}
      role={role}
      roles={data.roles}
      users={data.users}
      onSaveDetails={(patch) => data.saveDetails(role, patch)}
      onSaveCapabilities={(caps) => data.saveCapabilities(role.id, caps)}
      onAddMember={(userId, user) => data.addMember(role.id, userId, user)}
      onRemoveMember={(userId) => data.removeMember(role.id, userId)}
      onRemoveMembers={(userIds) => data.removeMembers(role.id, userIds)}
      onDelete={async () => {
        try {
          await data.remove(role.id);
          toast.success(t("roleDeleted", { name: role.name }), {
            compactTitle: t("deleteRole"),
            ...(deletingRoleIsReversible(role) && {
              duration: 6_000,
              action: { label: t("undo"), onClick: () => void restore(role.id) },
            }),
          });
          router.push("/permissions");
        } catch (err) {
          toast.error(apiErrorText(err, t, t("couldNotDeleteRole")), t("deleteRole"));
        }
      }}
      searchUsers={data.searchUsers}
      loadSeedDiff={() => rolesApi.seedDiff(role.id)}
      onResetToDefault={() => data.resetToDefault(role.id)}
    />
  );
}
