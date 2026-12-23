"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { BARE_FIELD, Row, RowGroup } from "@/components/common/form-rows";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScheduleOwner } from "@/lib/logistics";
import { showErrorToast, toast } from "@/lib/toast";

/** H59: a name with no login covers external vendors and volunteers. */
export type PendingOwner = { kind: "user"; user: UserOption } | { kind: "freeText"; name: string };

export function pendingOwnerToInput(
  owner: PendingOwner,
): { userId: number } | { freeTextName: string } {
  return owner.kind === "user" ? { userId: owner.user.id } : { freeTextName: owner.name };
}

const fullName = (person: { name?: string | null; surname?: string | null }) =>
  [person.name, person.surname].filter(Boolean).join(" ").trim();

/** H59: an existing item saves each change at once; a new one holds them until it exists. */
export function useCoordinators(scheduleId: number | undefined) {
  const { t } = useLocale();
  const [pending, setPending] = useState<PendingOwner[]>([]);
  const [saved, setSaved] = useState<ScheduleOwner[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (scheduleId === undefined) return;
    try {
      const r = await logisticsApi.scheduleOwners(scheduleId);
      setSaved(r.owners);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [scheduleId]);

  useEffect(() => {
    setSaved(null);
    void load();
  }, [load]);

  async function addSaved(input: { userId: number } | { freeTextName: string }) {
    if (scheduleId === undefined) return;
    setBusy(true);
    try {
      await logisticsApi.addScheduleOwner(scheduleId, input);
      await load();
      toast.success(t("userAffiliated"), { compactTitle: t("toastAddOwner") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotAddUser")), t("toastAddOwner"));
    } finally {
      setBusy(false);
    }
  }

  async function restore(owner: ScheduleOwner) {
    if (scheduleId === undefined) return;
    try {
      await logisticsApi.addScheduleOwner(
        scheduleId,
        owner.userId === null
          ? { freeTextName: owner.freeTextName ?? "" }
          : { userId: owner.userId },
      );
      await load();
    } catch (err) {
      showErrorToast(err, t("toastRemoveOwner"));
    }
  }

  async function removeSaved(owner: ScheduleOwner) {
    if (scheduleId === undefined) return;
    setBusy(true);
    try {
      await logisticsApi.removeScheduleOwner(scheduleId, owner.id);
      await load();
      toast.success(t("affiliationRemoved"), {
        compactTitle: t("toastRemoveOwner"),
        position: "bottom-center",
        undo: () => void restore(owner),
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveUser")), t("toastRemoveOwner"));
    } finally {
      setBusy(false);
    }
  }

  const owners: { key: string; userId?: number; name: string }[] =
    scheduleId === undefined
      ? pending.map((owner) =>
          owner.kind === "user"
            ? {
                key: `user:${owner.user.id}`,
                userId: owner.user.id,
                name: fullName(owner.user) || owner.user.email,
              }
            : { key: `text:${owner.name}`, name: owner.name },
        )
      : (saved ?? []).map((owner) => ({
          key: String(owner.id),
          userId: owner.userId ?? undefined,
          name: owner.freeTextName ?? (fullName(owner) || owner.email || ""),
        }));

  return {
    owners,
    pending,
    resetPending: useCallback(() => setPending([]), []),
    loading: scheduleId !== undefined && saved === null,
    error,
    reload: load,
    busy,
    addUser(user: UserOption) {
      if (scheduleId === undefined) setPending((list) => [...list, { kind: "user", user }]);
      else void addSaved({ userId: user.id });
    },
    addName(name: string) {
      if (scheduleId === undefined) setPending((list) => [...list, { kind: "freeText", name }]);
      else void addSaved({ freeTextName: name });
    },
    remove(index: number) {
      if (scheduleId === undefined) setPending((list) => list.filter((_, i) => i !== index));
      else if (saved) void removeSaved(saved[index]);
    },
  };
}

export function CoordinatorField({
  coordinators,
}: {
  coordinators: ReturnType<typeof useCoordinators>;
}) {
  const { t } = useLocale();
  if (coordinators.loading)
    return coordinators.error ? (
      <ContextualError
        message={apiErrorText(coordinators.error, t, t("couldNotLoadOwners"))}
        error={coordinators.error}
        onRetry={() => coordinators.reload()}
      />
    ) : (
      <SkeletonRegion>
        <SkeletonRows rows={2} compact />
      </SkeletonRegion>
    );
  return (
    <OwnerList
      busy={coordinators.busy}
      owners={coordinators.owners}
      onAddUser={coordinators.addUser}
      onAddName={coordinators.addName}
      onRemove={coordinators.remove}
    />
  );
}

function OwnerList({
  owners,
  busy = false,
  onAddUser,
  onAddName,
  onRemove,
}: {
  owners: { key: string; userId?: number; name: string }[];
  busy?: boolean;
  onAddUser: (user: UserOption) => void;
  onAddName: (name: string) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [missing, setMissing] = useState(false);
  const id = useId();

  async function search(query: string): Promise<UserOption[]> {
    try {
      const r = await logisticsApi.scheduleOwnerCandidates(query);
      return r.users.filter((user) => !owners.some((owner) => owner.userId === user.id));
    } catch (err) {
      const forbidden = err instanceof ApiError && err.status === 403;
      toast.error(t(forbidden ? "needScheduleManageSearch" : "searchFailed"), t("toastFindUsers"));
      return [];
    }
  }

  function addName() {
    if (busy) return;
    setMissing(!name.trim());
    if (!name.trim()) {
      document.getElementById(id)?.focus();
      return;
    }
    onAddName(name.trim());
    setName("");
  }

  return (
    <RowGroup title={t("ownersLabel")}>
      {owners.map((owner, index) => (
        <Row key={owner.key} icon={UserIcon}>
          <span className="min-w-0 flex-1 truncate text-sm">{owner.name}</span>
          <IconButton
            label={t("removeItemLabel", { name: owner.name })}
            variant="ghost"
            disabled={busy}
            onClick={() => onRemove(index)}
          >
            <XIcon />
          </IconButton>
        </Row>
      ))}
      <Row icon={MagnifyingGlassIcon}>
        {/* Remount after each pick: UserPicker keeps its chosen user as the trigger label. */}
        <UserPicker
          key={owners.length}
          value=""
          className={BARE_FIELD}
          search={search}
          minQueryLength={2}
          onChange={(_, user) => {
            if (user && !busy) onAddUser(user);
          }}
        />
      </Row>
      <Row icon={PlusIcon}>
        <Input
          id={id}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setMissing(false);
          }}
          aria-invalid={missing}
          aria-describedby={missing ? `${id}-error` : undefined}
          placeholder={t("ownerFreeTextPlaceholder")}
          aria-label={t("ownerFreeTextPlaceholder")}
          className={BARE_FIELD}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            addName();
          }}
        />
        {missing && <FieldError id={`${id}-error`}>{t("nameRequired")}</FieldError>}
        <Button type="button" variant="ghost" disabled={busy} onClick={addName}>
          {t("addNameAction")}
        </Button>
      </Row>
    </RowGroup>
  );
}
