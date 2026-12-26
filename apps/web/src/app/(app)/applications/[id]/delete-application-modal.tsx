"use client";

import { AlertModal } from "@/components/common/alert-modal";
import type { ApplicationForm } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";

/** H8, H11: deleting a form keeps the roles it granted, so the dialog says who keeps what. */
export function DeleteApplicationModal({
  name,
  rolesKept = [],
  open,
  pending,
  onOpenChange,
  onConfirm,
}: {
  name: string;
  rolesKept?: ApplicationForm["roles_kept_on_delete"];
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  return (
    <AlertModal
      open={open}
      onOpenChange={onOpenChange}
      title={t("deleteApplicationQuestion", { name })}
      description={t("deleteApplicationWarning")}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteAction")}
      destructive
      pending={pending}
      onConfirm={onConfirm}
    >
      {rolesKept.length > 0 && (
        <div className="space-y-1 text-pretty text-sm">
          {rolesKept.map((role) => (
            <p key={role.id}>
              {t("deleteApplicationRoleKept", { count: role.people, role: role.name })}
            </p>
          ))}
        </div>
      )}
    </AlertModal>
  );
}
