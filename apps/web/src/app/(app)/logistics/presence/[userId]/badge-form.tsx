"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { errorMessage, Field, InlineError } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { type AccreditationLookup, logisticsApi, personName } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/** H22/H23: assign, replace or withdraw a badge when the desk got it wrong. */
export function BadgeForm({
  person,
  onChanged,
}: {
  person: AccreditationLookup;
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [badgeId, setBadgeId] = useState("");
  const [reason, setReason] = useState("");
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accredited = person.alreadyAccredited;

  const run = async (action: () => Promise<unknown>, done: string, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      toast.success(done, { compactTitle: t("badge") });
      setBadgeId("");
      setReason("");
      onChanged();
    } catch (err) {
      setError(errorMessage(err, t, fallback));
    } finally {
      setBusy(false);
      setConfirmingRemoval(false);
    }
  };

  const newBadge = badgeId.trim();
  const assign = () =>
    run(
      () =>
        logisticsApi.checkInUser({ userId: person.userId, badgeId: newBadge, method: "manual" }),
      t("badgeAssigned", { badgeId: newBadge, name: personName(person) }),
      t("checkInFailed"),
    );
  const rotate = () =>
    run(
      () =>
        logisticsApi.rotate({ userId: person.userId, newBadgeId: newBadge, reason: reason.trim() }),
      t("badgeRotatedTo", { badge: newBadge }),
      t("badgeRotationFailed"),
    );
  const remove = () =>
    run(
      () => logisticsApi.removeBadge({ userId: person.userId, reason: reason.trim() }),
      t("badgeRemoved"),
      t("badgeRemovalFailed"),
    );

  return (
    <>
      <form
        className="space-y-4 border-t pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          void (accredited ? rotate() : assign());
        }}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <Field id="person-badge" label={accredited ? t("newBadgeLabel") : t("badgeIdLabel")}>
            <Input
              id="person-badge"
              value={badgeId}
              onChange={(event) => setBadgeId(event.target.value)}
              autoComplete="off"
            />
          </Field>
          {accredited && (
            <Field id="person-badge-reason" label={t("reasonLabel")}>
              <Input
                id="person-badge-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={t("reasonPlaceholder")}
              />
            </Field>
          )}
        </div>
        {error && <InlineError message={error} />}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            disabled={busy || !newBadge || (accredited && !reason.trim())}
            loading={busy}
          >
            {accredited ? t("rotateBadge") : t("assignBadgeAction")}
          </Button>
          {accredited && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || !reason.trim()}
              onClick={() => setConfirmingRemoval(true)}
            >
              {t("removeBadge")}
            </Button>
          )}
        </div>
      </form>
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
    </>
  );
}
