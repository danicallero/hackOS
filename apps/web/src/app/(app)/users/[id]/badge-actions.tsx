"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { errorMessage, Field, InlineError } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { type AccreditationLookup, logisticsApi, personName } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/**
 * H22/H23: fix a badge from the record by typing its code; reading it by camera
 * or RFID is done in the mobile app.
 */
export function BadgeActions({
  person,
  onChanged,
}: {
  person: AccreditationLookup;
  onChanged: () => void;
}) {
  const { t } = useLocale();
  const [dialog, setDialog] = useState<"save" | "remove" | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accredited = person.alreadyAccredited;
  const badgeId = code.trim();

  const open = (next: "save" | "remove") => {
    setCode("");
    setError("");
    setDialog(next);
  };
  const run = async (action: () => Promise<unknown>, done: string, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      toast.success(done, { compactTitle: t("badge") });
      setDialog(null);
      onChanged();
    } catch (err) {
      setError(errorMessage(err, t, fallback));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    accredited
      ? run(
          () =>
            logisticsApi.rotate({
              userId: person.userId,
              currentBadgeId: person.currentBadge ?? undefined,
              newBadgeId: badgeId,
            }),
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
  const saveLabel = accredited ? t("rotateBadge") : t("assignBadgeAction");

  return (
    <>
      {accredited ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={t("badge")} variant="outline">
              <DotsThreeIcon aria-hidden="true" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => open("save")}>{saveLabel}</DropdownMenuItem>
            {person.currentBadge && (
              <DropdownMenuItem variant="destructive" onSelect={() => open("remove")}>
                {t("removeBadge")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Button onClick={() => open("save")}>{saveLabel}</Button>
      )}
      <Modal
        open={dialog === "save"}
        onOpenChange={(next) => !next && setDialog(null)}
        size="sm"
        title={saveLabel}
        description={
          accredited ? t("badgeStopsWorking", { badge: person.currentBadge ?? "" }) : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDialog(null)} disabled={busy}>
              {t("cancel")}
            </Button>
            <Button onClick={() => void save()} disabled={busy || !badgeId} loading={busy}>
              {saveLabel}
            </Button>
          </>
        }
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (badgeId && !busy) void save();
          }}
        >
          <Field id="person-badge" label={t("badgeIdLabel")}>
            <Input
              id="person-badge"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
            />
          </Field>
          {error && <InlineError message={error} />}
        </form>
      </Modal>
      <AlertModal
        open={dialog === "remove"}
        onOpenChange={(next) => !next && setDialog(null)}
        title={t("removeBadge")}
        description={t("removeBadgeConfirm", { badge: person.currentBadge ?? "" })}
        cancelLabel={t("cancel")}
        confirmLabel={t("removeBadge")}
        destructive
        pending={busy}
        onConfirm={() => void remove()}
      >
        {error && <InlineError message={error} />}
      </AlertModal>
    </>
  );
}
