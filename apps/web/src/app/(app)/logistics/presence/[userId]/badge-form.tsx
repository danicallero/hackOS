"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { errorMessage, Field, InlineError } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { type AccreditationLookup, logisticsApi, personName } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/**
 * H22/H23: fix a badge from the record by typing its code; reading it by camera
 * or RFID is done in the mobile app.
 */
export function BadgeForm({
  person,
  onChanged,
}: {
  person: AccreditationLookup;
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [code, setCode] = useState("");
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accredited = person.alreadyAccredited;
  const badgeId = code.trim();

  const run = async (action: () => Promise<unknown>, done: string, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      toast.success(done, { compactTitle: t("badge") });
      setCode("");
      onChanged();
    } catch (err) {
      setError(errorMessage(err, t, fallback));
    } finally {
      setBusy(false);
      setConfirmingRemoval(false);
    }
  };

  const save = () =>
    accredited
      ? run(
          () => logisticsApi.rotate({ userId: person.userId, newBadgeId: badgeId }),
          t("badgeRotatedTo", { badge: badgeId }),
          t("badgeRotationFailed"),
        )
      : run(
          () => logisticsApi.checkInUser({ userId: person.userId, badgeId, method: "manual" }),
          t("badgeAssigned", { badgeId, name: personName(person) }),
          t("checkInFailed"),
        );
  const remove = () =>
    run(
      () => logisticsApi.removeBadge({ userId: person.userId }),
      t("badgeRemoved"),
      t("badgeRemovalFailed"),
    );

  return (
    <form
      className="space-y-3 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field id="person-badge" label={accredited ? t("newBadgeLabel") : t("badgeIdLabel")}>
        <div className="flex flex-wrap gap-2">
          <Input
            id="person-badge"
            className="w-full sm:w-64"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
          />
          <Button type="submit" disabled={busy || !badgeId} loading={busy}>
            {accredited ? t("rotateBadge") : t("assignBadgeAction")}
          </Button>
          {person.currentBadge && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmingRemoval(true)}
            >
              {t("removeBadge")}
            </Button>
          )}
        </div>
      </Field>
      {error && <InlineError message={error} />}
      <AlertModal
        open={confirmingRemoval}
        onOpenChange={setConfirmingRemoval}
        title={t("removeBadge")}
        description={t("removeBadgeConfirm", { badge: person.currentBadge ?? "" })}
        cancelLabel={t("cancel")}
        confirmLabel={t("removeBadge")}
        destructive
        pending={busy}
        onConfirm={() => void remove()}
      />
    </form>
  );
}
