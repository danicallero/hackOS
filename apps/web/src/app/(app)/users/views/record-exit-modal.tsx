"use client";

import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Modal } from "@/components/common/modal";
import { errorMessage, Field } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { fromDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/**
 * H24/H54: an account awaiting removal has no identity to open, so the exit is recorded from the
 * returned badge.
 */
export function RecordExitModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [badgeId, setBadgeId] = useState("");
  const [scannedAt, setScannedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);

  const save = async () => {
    if (!badgeId.trim()) return setMissing(true);
    setBusy(true);
    setError("");
    try {
      const card = await logisticsApi.presenceLookup(badgeId.trim());
      if (!card.pendingExit) {
        setError(t("badgeNotPendingExit"));
        return;
      }
      await logisticsApi.presenceScan({
        badgeId: card.badgeId,
        kind: "out",
        scannedAt: fromDatetimeLocal(scannedAt) ?? undefined,
      });
      toast.success(t("exitRecorded"), { compactTitle: t("toastRecordPresence") });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, t, t("presenceScanFailed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      pending={busy}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("registerExit")}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {t("registerExit")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="exit-badge" label={t("badgeIdLabel")} required>
          <Input
            id="exit-badge"
            aria-required
            value={badgeId}
            onChange={(event) => {
              setBadgeId(event.target.value);
              setMissing(false);
            }}
            autoComplete="off"
            aria-invalid={missing || undefined}
            aria-describedby={missing ? "exit-badge-error" : undefined}
          />
          {missing && <FieldError id="exit-badge-error">{t("fieldRequired")}</FieldError>}
        </Field>
        <Field id="exit-time" label={t("timeLabel")} required>
          <DateTimeInput id="exit-time" aria-required value={scannedAt} onChange={setScannedAt} />
        </Field>
        {error && <ContextualError message={error} />}
      </div>
    </Modal>
  );
}
