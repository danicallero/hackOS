"use client";

import { useId, useState } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocale } from "@/lib/i18n";
import type { RoleSummary, UserListItem } from "@/lib/types";
import { rolePerson } from "./helpers";

/** Where `role` can take people from. */
export const rolesWithPeople = (roles: RoleSummary[], role: RoleSummary) =>
  roles.filter((r) => r.id !== role.id && !r.deletedAt && r.memberIds.length > 0);

/** H8: gives `role` once, to everyone who has another role now. */
export function AddFromRoleDialog({
  role,
  roles,
  users,
  open,
  onOpenChange,
  onAdd,
}: {
  role: RoleSummary;
  roles: RoleSummary[];
  users: Map<number, UserListItem>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves to false when it failed, so the choices stay. */
  onAdd: (sourceRoleId: number) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const id = useId();
  const [sourceId, setSourceId] = useState("");
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const sources = rolesWithPeople(roles, role);
  const source = sources.find((r) => String(r.id) === sourceId);
  const people = (source?.memberIds ?? [])
    .filter((userId) => !role.memberIds.includes(userId))
    .map((userId) => rolePerson(userId, users, t));

  function close() {
    setSourceId("");
    setMissing(false);
    onOpenChange(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!source) {
      setMissing(true);
      return;
    }
    setPending(true);
    const added = await onAdd(source.id);
    setPending(false);
    if (added) close();
  }

  return (
    <Modal
      open={open}
      pending={pending}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={t("addFromRole")}
      size="sm"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={close}>
            {t("cancel")}
          </Button>
          <SubmitButton form={`${id}-form`} pending={pending}>
            {t("addAction")}
          </SubmitButton>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} noValidate className="space-y-4 pb-1">
        <div className="space-y-2">
          <Label htmlFor={id} required>
            {t("colRole")}
          </Label>
          <Select
            value={sourceId}
            onValueChange={(value) => {
              setSourceId(value);
              setMissing(false);
            }}
          >
            <SelectTrigger
              className="w-full"
              id={id}
              aria-required
              aria-invalid={missing || undefined}
              aria-describedby={missing ? `${id}-error` : source ? `${id}-people` : undefined}
            >
              <SelectValue placeholder={t("addFromRolePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {sources.map((r) => (
                <SelectItem key={r.id} value={String(r.id)}>
                  <span className="flex items-center gap-2">
                    {r.name}
                    <span className="text-muted-foreground tabular-nums">{r.memberIds.length}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {missing && <FieldError id={`${id}-error`}>{t("fieldRequired")}</FieldError>}
        </div>
        {/* Always there, so choosing a role does not move the button. */}
        <div id={`${id}-people`} className="flex min-h-8 items-center gap-3 text-sm">
          {source && (
            <>
              <AvatarStack people={people} label={t("membersTitle")} />
              <span>
                {people.length === 0
                  ? t("addFromRoleNobody")
                  : people.length === 1
                    ? t("addFromRolePeopleOne", { count: people.length, role: role.name })
                    : t("addFromRolePeopleOther", { count: people.length, role: role.name })}
              </span>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
