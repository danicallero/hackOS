"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { errorMessage, Field } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { useLoadErrorToast } from "@/hooks/use-load-error-toast";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { type AccreditationLookup, logisticsApi, personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";

/** H22-H24: each read sits behind its own capability. */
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
  useLoadErrorToast(card.error, card.reload, {
    failed: "userLookupFailed",
    loaded: "userLookupDone",
  });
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

/** H22/H23: reading a badge by camera or RFID happens in the mobile app. */
export function useBadgeActions(person: AccreditationLookup | null, onChanged: () => void) {
  const { t } = useLocale();
  const [dialog, setDialog] = useState<"save" | "remove" | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const accredited = person?.alreadyAccredited ?? false;
  const badgeId = code.trim();

  const open = (next: "save" | "remove") => {
    setCode("");
    setError("");
    setMissing(false);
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
          t("badgeAssigned", { badgeId, name: personName(person, t) }),
          t("checkInFailed"),
        );
  const remove = () =>
    run(
      () => logisticsApi.removeBadge({ userId: person.userId }),
      t("badgeRemoved"),
      t("badgeRemovalFailed"),
    );
  const submit = () => {
    setMissing(!badgeId);
    if (badgeId && !busy) void save();
  };
  const saveLabel = accredited ? t("rotateBadge") : t("assignBadgeAction");

  return {
    primary: accredited ? null : (
      <Button onClick={() => open("save")}>
        <IdentificationBadgeIcon aria-hidden="true" />
        {saveLabel}
      </Button>
    ),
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
          pending={busy}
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
              <Button onClick={submit} loading={busy}>
                {saveLabel}
              </Button>
            </>
          }
        >
          <form
            noValidate
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <Field id="person-badge" label={t("badgeIdLabel")} required>
              <Input
                id="person-badge"
                aria-required
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  setMissing(false);
                }}
                autoComplete="off"
                aria-invalid={missing || undefined}
                aria-describedby={missing ? "person-badge-error" : undefined}
              />
              {missing && <FieldError id="person-badge-error">{t("fieldRequired")}</FieldError>}
            </Field>
            {error && <ContextualError message={error} />}
          </form>
        </Modal>
        <AlertModal
          open={dialog === "remove"}
          onOpenChange={(next) => !next && setDialog(null)}
          title={t("removeBadgeQuestion", { badge: person.currentBadge ?? "" })}
          description={t("removeBadgeConfirm")}
          cancelLabel={t("cancel")}
          confirmLabel={t("removeBadge")}
          destructive
          pending={busy}
          onConfirm={() => void remove()}
        >
          {error && <ContextualError message={error} />}
        </AlertModal>
      </>
    ),
  };
}
