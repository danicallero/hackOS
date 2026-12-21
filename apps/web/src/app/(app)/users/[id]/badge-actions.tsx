"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { Modal } from "@/components/common/modal";
import { errorMessage, Field, InlineError } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { type AccreditationLookup, logisticsApi, personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";

/**
 * H22-H24: what the accreditation desk reads about a person (badge, event
 * access) and the last door pass, each behind its own capability.
 */
export function usePersonAccreditation(userId: number) {
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const canScanDoor = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const canReadPresence = canScanDoor || canStats;
  const card = useServerResource(
    ["logistics", "person", userId],
    () => logisticsApi.lookupUser(userId),
    { enabled: canAccredit && Number.isFinite(userId) },
  );
  const timeline = useServerResource(
    ["users", userId, "presence-timeline"],
    (signal) => logisticsApi.presenceTimeline(userId, signal),
    { enabled: canReadPresence && Number.isFinite(userId) },
  );
  const lastPass = timeline.data?.signals.findLast(
    (signal) => signal.kind === "in" || signal.kind === "out",
  );
  // "Outside" says nothing about someone the event does not admit (H22).
  const showPresence = lastPass && (lastPass.kind === "in" || card.data?.hasEventAccess !== false);
  return {
    canAccredit,
    canReadPresence,
    card,
    timeline,
    inside: showPresence ? lastPass.kind === "in" : null,
    reload: () => {
      void card.reload();
      void timeline.reload();
    },
  };
}

/**
 * H22/H23: assign a badge (the record's primary action), or rotate and remove
 * it from the record's menu. Reading it by camera or RFID is done in the
 * mobile app.
 */
export function useBadgeActions(person: AccreditationLookup | null, onChanged: () => void) {
  const { t } = useLocale();
  const [dialog, setDialog] = useState<"save" | "remove" | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accredited = person?.alreadyAccredited ?? false;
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

  if (!person) return { primary: null, menuItems: null, dialogs: null };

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

  return {
    primary: accredited ? null : <Button onClick={() => open("save")}>{saveLabel}</Button>,
    menuItems: accredited ? (
      <>
        <DropdownMenuItem onSelect={() => open("save")}>
          <IdentificationBadgeIcon aria-hidden="true" />
          {saveLabel}
        </DropdownMenuItem>
        {person.currentBadge && (
          <DropdownMenuItem variant="destructive" onSelect={() => open("remove")}>
            <ProhibitIcon aria-hidden="true" />
            {t("removeBadge")}
          </DropdownMenuItem>
        )}
      </>
    ) : null,
    dialogs: (
      <>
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
    ),
  };
}
