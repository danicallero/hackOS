"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { IconButton } from "@/components/common/icon-button";
import { Spinner } from "@/components/common/spinner";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScheduleOwner } from "@/lib/logistics";
import { toast } from "@/lib/toast";

/**
 * A coordinator picked before the item exists (H59): a hackOS account, or a
 * name with no login such as an external vendor or a volunteer.
 */
export type PendingOwner = { kind: "user"; user: UserOption } | { kind: "freeText"; name: string };

export function pendingOwnerToInput(
  owner: PendingOwner,
): { userId: number } | { freeTextName: string } {
  return owner.kind === "user" ? { userId: owner.user.id } : { freeTextName: owner.name };
}

const fullName = (person: { name?: string | null; surname?: string | null }) =>
  [person.name, person.surname].filter(Boolean).join(" ").trim();

/**
 * H59. An existing item saves each change at once; a new one keeps them in the
 * caller until the row they belong to exists.
 */
export function CoordinatorField({
  scheduleId,
  pending,
  onPendingChange,
}: {
  scheduleId: number | undefined;
  pending: PendingOwner[];
  onPendingChange: (next: PendingOwner[]) => void;
}) {
  return scheduleId ? (
    <SavedOwners scheduleId={scheduleId} />
  ) : (
    <OwnerList
      owners={pending.map((owner) =>
        owner.kind === "user"
          ? {
              key: `user:${owner.user.id}`,
              userId: owner.user.id,
              name: fullName(owner.user) || owner.user.email,
            }
          : { key: `text:${owner.name}`, name: owner.name },
      )}
      onAddUser={(user) => onPendingChange([...pending, { kind: "user", user }])}
      onAddName={(name) => onPendingChange([...pending, { kind: "freeText", name }])}
      onRemove={(index) => onPendingChange(pending.filter((_, i) => i !== index))}
    />
  );
}

function SavedOwners({ scheduleId }: { scheduleId: number }) {
  const { t } = useLocale();
  const [owners, setOwners] = useState<ScheduleOwner[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await logisticsApi.scheduleOwners(scheduleId);
      setOwners(r.owners);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotLoadOwners")));
    }
  }, [scheduleId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(input: { userId: number } | { freeTextName: string }) {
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

  async function remove(ownerId: number) {
    setBusy(true);
    try {
      await logisticsApi.removeScheduleOwner(scheduleId, ownerId);
      await load();
      toast.success(t("affiliationRemoved"), { compactTitle: t("toastRemoveOwner") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveUser")), t("toastRemoveOwner"));
    } finally {
      setBusy(false);
    }
  }

  if (owners === null)
    return error ? (
      <ContextualError message={error} onRetry={() => void load()} />
    ) : (
      <Spinner className="size-5" />
    );
  return (
    <OwnerList
      busy={busy}
      owners={owners.map((owner) => ({
        key: String(owner.id),
        userId: owner.userId ?? undefined,
        name: owner.freeTextName ?? (fullName(owner) || owner.email || ""),
      }))}
      onAddUser={(user) => void add({ userId: user.id })}
      onAddName={(freeTextName) => void add({ freeTextName })}
      onRemove={(index) => void remove(owners[index].id)}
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
    if (!name.trim() || busy) return;
    onAddName(name.trim());
    setName("");
  }

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{t("ownersLabel")}</legend>
      {/* Remount after each pick: UserPicker keeps its chosen user as the trigger label. */}
      <UserPicker
        key={owners.length}
        inDialog
        value=""
        search={search}
        minQueryLength={2}
        onChange={(_, user) => {
          if (user && !busy) onAddUser(user);
        }}
      />
      <div className="flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("ownerFreeTextPlaceholder")}
          aria-label={t("ownerFreeTextPlaceholder")}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            addName();
          }}
        />
        <Button type="button" variant="outline" disabled={busy || !name.trim()} onClick={addName}>
          {t("addAction")}
        </Button>
      </div>
      {owners.length > 0 && (
        <ul className="divide-y">
          {owners.map((owner, index) => (
            <li key={owner.key} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate text-sm">{owner.name}</span>
              <IconButton
                label={`${t("remove")}: ${owner.name}`}
                size="icon-sm"
                variant="ghost"
                disabled={busy}
                onClick={() => onRemove(index)}
              >
                <XIcon className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
