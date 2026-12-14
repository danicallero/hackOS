"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { errorMessage, InlineError } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { type AccreditationLookup, logisticsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/** H23: withdraw a badge that should stop working; linking one is done in the mobile app. */
export function RemoveBadge({
  person,
  onRemoved,
}: {
  person: AccreditationLookup;
  onRemoved: () => void;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!person.currentBadge) return null;

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await logisticsApi.removeBadge({ userId: person.userId });
      toast.success(t("badgeRemoved"), { compactTitle: t("badge") });
      onRemoved();
    } catch (err) {
      setError(errorMessage(err, t, t("badgeRemovalFailed")));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-3 border-t pt-4">
      {error && <InlineError message={error} />}
      <Button variant="outline" onClick={() => setConfirming(true)}>
        {t("removeBadge")}
      </Button>
      <AlertModal
        open={confirming}
        onOpenChange={setConfirming}
        title={t("removeBadge")}
        description={t("removeBadgeConfirm", { badge: person.currentBadge })}
        cancelLabel={t("cancel")}
        confirmLabel={t("removeBadge")}
        destructive
        pending={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
