"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams, useRouter } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageLayout } from "@/components/common/page-layout";
import { Spinner } from "@/components/common/spinner";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { rolesApi } from "@/lib/roles-api";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { RoleEditor } from "../role-editor";
import { useRoles } from "../use-roles";

/** H8: one role's record, opened from the roles list. */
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

  if (data.loading) return <Spinner className="size-5" />;
  if (data.loadError)
    return <ContextualError message={data.loadError} onRetry={() => void data.load()} />;
  if (!role)
    return (
      <PageLayout>
        <BackLink href="/permissions" label={t("rolesTitle")} />
        <EmptyState art="warning" title={t("roleNotFound")} />
      </PageLayout>
    );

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
          toast.success(t("roleDeleted"), { compactTitle: t("deleteRole") });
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
