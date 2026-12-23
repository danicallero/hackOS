"use client";

// H46.

import { useEffect, useState } from "react";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { RoomAssignments } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import type { EnterpriseSummary } from "@/lib/types";

/**
 * H46: picks which company a room belongs to, not which of that company's queues
 * it serves; that is decided on the queue's own page. With a single queue the
 * server links the room to it automatically.
 */
export function AssignmentsEditor({
  roomId,
  assignments,
  enterprises,
  onSetEnterprise,
  onClearEnterprise,
}: {
  roomId: number;
  assignments: RoomAssignments | null;
  enterprises: EnterpriseSummary[];
  onSetEnterprise: (enterpriseId: number) => Promise<void>;
  onClearEnterprise: () => Promise<void>;
}) {
  const { t } = useLocale();
  const assigned = assignments?.enterprise ?? null;
  const serving = assignments?.queueGroup ?? null;

  const [enterpriseId, setEnterpriseId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [companyMissing, setCompanyMissing] = useState(false);
  const assignedEnterpriseId = assignments?.enterprise?.enterprise_id ?? 0;

  useEffect(() => {
    setEnterpriseId(assignedEnterpriseId ? String(assignedEnterpriseId) : "");
  }, [assignedEnterpriseId]);

  const canPickEnterprise = enterprises.length > 0;

  return (
    <div className="space-y-(--space-within-section)">
      <div className="space-y-2">
        <Label id={`room-enterprise-label-${roomId}`} required={canPickEnterprise}>
          {t("roomEnterpriseLabel")}
        </Label>
        {canPickEnterprise ? (
          <EntityCombobox
            id={`room-enterprise-${roomId}`}
            options={enterprises}
            value={enterpriseId}
            onChange={(value) => {
              setEnterpriseId(value);
              setCompanyMissing(false);
            }}
            getId={(enterprise) => enterprise.id}
            getLabel={(enterprise) => enterprise.name}
            placeholder={t("noEnterpriseAssigned")}
            searchPlaceholder={t("searchEnterprisesPlaceholder")}
            emptyText={t("noMatchingResultsPeriod")}
            aria-labelledby={`room-enterprise-label-${roomId}`}
            aria-required
            aria-invalid={companyMissing || undefined}
            aria-describedby={companyMissing ? `room-enterprise-error-${roomId}` : undefined}
            disabled={busy !== null}
          />
        ) : (
          <p className="text-muted-foreground text-sm">
            {assigned?.enterprise_name ?? t("noEnterpriseAssigned")}
          </p>
        )}
        {companyMissing && (
          <FieldError id={`room-enterprise-error-${roomId}`}>{t("companyRequired")}</FieldError>
        )}
        <div className="flex flex-wrap gap-2">
          {canPickEnterprise && (
            <Button
              type="button"
              variant="outline"
              disabled={
                busy !== null ||
                (assignedEnterpriseId > 0 && Number(enterpriseId) === assignedEnterpriseId)
              }
              onClick={async () => {
                if (!enterpriseId) {
                  setCompanyMissing(true);
                  document.getElementById(`room-enterprise-${roomId}`)?.focus();
                  return;
                }
                setBusy("enterprise");
                try {
                  await onSetEnterprise(Number(enterpriseId));
                  toast.success(t("enterpriseAssigned"), {
                    compactTitle: t("toastAssignCompany"),
                  });
                } catch (err) {
                  toast.error(
                    apiErrorText(err, t, t("couldNotAssignEnterprise")),
                    t("toastAssignCompany"),
                  );
                } finally {
                  setBusy(null);
                }
              }}
              loading={busy === "enterprise"}
            >
              {t("setEnterprise")}
            </Button>
          )}
          {assigned && (
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={async () => {
                setBusy("clear");
                try {
                  await onClearEnterprise();
                  toast.success(t("enterpriseCleared"), {
                    compactTitle: t("toastUnassignCompany"),
                    position: "bottom-center",
                    // Leaving the company also stops the room serving its queue, which assigning
                    // the company again may not restore.
                    undo: serving
                      ? undefined
                      : () =>
                          void onSetEnterprise(assigned.enterprise_id).catch((err) =>
                            showErrorToast(err, t("toastUnassignCompany")),
                          ),
                  });
                } catch (err) {
                  toast.error(
                    apiErrorText(err, t, t("couldNotAssignEnterprise")),
                    t("toastUnassignCompany"),
                  );
                } finally {
                  setBusy(null);
                }
              }}
              loading={busy === "clear"}
            >
              {t("clearEnterprise")}
            </Button>
          )}
        </div>
        {assigned && (
          <p className="type-meta">
            {serving
              ? t("roomServingQueue", { queue: serving.display_name })
              : t("manageFromQueuePage")}
          </p>
        )}
      </div>
    </div>
  );
}
