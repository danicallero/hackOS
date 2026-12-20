"use client";

import { useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Modal } from "@/components/common/modal";
import { errorMessage, Field, InlineError } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fromDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/**
 * H24/H54: a person waiting to leave before their account is removed has no
 * identity to open, so their exit is recorded from the badge they hand back.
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

  const save = async () => {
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
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("registerExit")}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={busy || !badgeId.trim()} loading={busy}>
            {t("registerExit")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="exit-badge" label={t("badgeIdLabel")}>
          <Input
            id="exit-badge"
            value={badgeId}
            onChange={(event) => setBadgeId(event.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field id="exit-time" label={t("timeLabel")}>
          <DateTimeInput id="exit-time" value={scannedAt} onChange={setScannedAt} />
        </Field>
        {error && <InlineError message={error} />}
      </div>
    </Modal>
  );
}
