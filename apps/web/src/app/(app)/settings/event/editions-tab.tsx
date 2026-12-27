"use client";

import {
  type AdminEditionSummary,
  EDITION_KEY_PATTERN,
  type EditionStatus,
} from "@hackos/shared/editions";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useId, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { DateTimeInput } from "@/components/common/datetime-input";
import { LoadFailure } from "@/components/common/load-failure";
import { Modal } from "@/components/common/modal";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate, fromDatetimeLocal } from "@/lib/datetime";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { useLocale } from "@/lib/i18n";
import { invalidateAllServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Tone } from "@/lib/tones";

const STATUS_TONE: Record<EditionStatus, Tone> = {
  draft: "neutral",
  active: "success",
  closed: "warning",
};

export function EditionsTab() {
  const { t, language } = useLocale();
  const { refresh } = useSessionContext();
  const { data, error, reload } = useServerResource<{ items: AdminEditionSummary[] }>(
    ["editions", "admin"],
    (signal) => api.get<{ items: AdminEditionSummary[] }>("/api/editions", { signal }),
  );
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<AdminEditionSummary | null>(null);
  const [deleting, setDeleting] = useState<AdminEditionSummary | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const statusLabel: Record<EditionStatus, string> = {
    draft: t("editionStatusDraft"),
    active: t("editionStatusActive"),
    closed: t("editionStatusClosed"),
  };

  /** Lifecycle changes alter what every screen shows. */
  async function afterChange() {
    invalidateAllServerState();
    void reload();
    await refresh();
  }

  async function transition(
    edition: AdminEditionSummary,
    action: "activate" | "close" | "reopen",
    success: string,
  ) {
    setPendingKey(edition.eventKey);
    try {
      await api.post(`/api/editions/${encodeURIComponent(edition.eventKey)}/${action}`);
      toast.success(success);
      setClosing(null);
      await afterChange();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateEdition")), t("editions"));
    } finally {
      setPendingKey(null);
    }
  }

  async function remove(edition: AdminEditionSummary) {
    setPendingKey(edition.eventKey);
    try {
      await api.delete(`/api/editions/${encodeURIComponent(edition.eventKey)}`);
      toast.success(t("editionDeleted"));
      setDeleting(null);
      await afterChange();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateEdition")), t("editions"));
    } finally {
      setPendingKey(null);
    }
  }

  if (error && !data) {
    return (
      <LoadFailure
        title={t("couldNotLoadEventSettings")}
        error={error}
        onRetry={async () => reload()}
      />
    );
  }

  const items = data?.items ?? [];

  return (
    <div className="space-y-2">
      <ul className="divide-y divide-border border-y border-border sm:grid sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-4">
        {items.map((edition) => {
          const dates = [edition.startsAt, edition.endsAt]
            .filter((value): value is string => !!value)
            .map((value) => formatEventDate(value, language, "date"))
            .join(" – ");
          const pending = pendingKey === edition.eventKey;
          return (
            <li
              key={edition.eventKey}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:col-span-full sm:grid sm:grid-cols-subgrid"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate type-label">{edition.name}</p>
                <p className="truncate type-meta">
                  {[edition.eventKey, dates].filter(Boolean).join(", ")}
                </p>
              </div>
              <StatusBadge tone={STATUS_TONE[edition.status]}>
                {statusLabel[edition.status]}
              </StatusBadge>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {edition.status === "draft" && (
                  <Button
                    type="button"
                    variant="outline"
                    loading={pending}
                    onClick={() => void transition(edition, "activate", t("editionMadeCurrent"))}
                  >
                    {t("editionMakeCurrent")}
                  </Button>
                )}
                {edition.status === "active" && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setClosing(edition)}
                  >
                    {t("editionClose")}
                  </Button>
                )}
                {edition.status === "closed" && (
                  <Button
                    type="button"
                    variant="outline"
                    loading={pending}
                    onClick={() => void transition(edition, "reopen", t("editionReopenedDone"))}
                  >
                    {t("editionReopen")}
                  </Button>
                )}
                {edition.deletable && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setDeleting(edition)}
                  >
                    {t("editionDelete")}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="outline" onClick={() => setCreating(true)}>
        <PlusIcon aria-hidden="true" />
        {t("editionCreate")}
      </Button>

      <CreateEditionModal
        open={creating}
        onOpenChange={setCreating}
        onCreated={async () => {
          setCreating(false);
          toast.success(t("editionCreated"));
          await afterChange();
        }}
      />

      <AlertModal
        open={closing !== null}
        onOpenChange={(open) => !open && setClosing(null)}
        title={t("editionCloseTitle", { name: closing?.name ?? "" })}
        description={t("editionCloseConsequences")}
        cancelLabel={t("cancel")}
        confirmLabel={t("editionClose")}
        pending={closing !== null && pendingKey === closing.eventKey}
        destructive
        onConfirm={() => closing && void transition(closing, "close", t("editionClosedDone"))}
      />

      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("editionDeleteTitle", { name: deleting?.name ?? "" })}
        description={t("editionDeleteConsequences")}
        cancelLabel={t("cancel")}
        confirmLabel={t("editionDelete")}
        pending={deleting !== null && pendingKey === deleting.eventKey}
        destructive
        onConfirm={() => deleting && void remove(deleting)}
      />
    </div>
  );
}

function CreateEditionModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void>;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [eventKey, setEventKey] = useState("");
  const [name, setName] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const nameMissing = invalid && !name.trim();
  const keyInvalid = invalid && !EDITION_KEY_PATTERN.test(eventKey);

  function change(next: boolean) {
    if (!next) {
      setEventKey("");
      setName("");
      setStartsAt("");
      setEndsAt("");
      setInvalid(false);
    }
    onOpenChange(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!EDITION_KEY_PATTERN.test(eventKey) || !name.trim()) {
      setInvalid(true);
      focusFirstInvalid(document.getElementById(formId));
      return;
    }
    setPending(true);
    try {
      await api.post("/api/editions", {
        eventKey,
        name: name.trim(),
        ...(startsAt ? { startsAt: fromDatetimeLocal(`${startsAt}T00:00`) } : {}),
        ...(endsAt ? { endsAt: fromDatetimeLocal(`${endsAt}T23:59`) } : {}),
      });
      setPending(false);
      change(false);
      await onCreated();
    } catch (err) {
      setPending(false);
      toast.error(apiErrorText(err, t, t("couldNotUpdateEdition")), t("editions"));
    }
  }

  return (
    <Modal
      open={open}
      pending={pending}
      onOpenChange={change}
      title={t("editionCreate")}
      size="sm"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={() => change(false)}>
            {t("cancel")}
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {t("editionCreate")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4 py-1" noValidate>
        <div className="space-y-(--space-related)">
          <Label htmlFor={`${formId}-name`} required>
            {t("editionName")}
          </Label>
          <Input
            id={`${formId}-name`}
            aria-required
            value={name}
            aria-invalid={nameMissing}
            aria-describedby={nameMissing ? `${formId}-name-error` : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {nameMissing && <FieldError id={`${formId}-name-error`}>{t("fieldRequired")}</FieldError>}
        </div>
        <div className="space-y-(--space-related)">
          <Label htmlFor={`${formId}-key`} required>
            {t("editionKey")}
          </Label>
          <Input
            id={`${formId}-key`}
            aria-required
            value={eventKey}
            aria-invalid={keyInvalid}
            aria-describedby={keyInvalid ? `${formId}-key-error` : undefined}
            onChange={(event) => setEventKey(event.target.value.toLowerCase())}
          />
          {keyInvalid && (
            <FieldError id={`${formId}-key-error`}>{t("editionKeyInvalid")}</FieldError>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-(--space-related)">
            <Label htmlFor={`${formId}-starts`}>{t("editionStartsAt")}</Label>
            <DateTimeInput
              id={`${formId}-starts`}
              type="date"
              clearable={false}
              value={startsAt}
              onChange={setStartsAt}
            />
          </div>
          <div className="space-y-(--space-related)">
            <Label htmlFor={`${formId}-ends`}>{t("editionEndsAt")}</Label>
            <DateTimeInput
              id={`${formId}-ends`}
              type="date"
              clearable={false}
              value={endsAt}
              min={startsAt || undefined}
              onChange={setEndsAt}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
