"use client";

// Late submission permits (H10, H12): let an existing account, with no response
// or only a draft, submit this form once outside its window.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useId, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Modal } from "@/components/common/modal";
import { RowActions } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { fromLocalInput } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { showErrorToast, toast } from "@/lib/toast";

interface LateGrant {
  user_id: number;
  name: string | null;
  surname: string | null;
  email: string;
  auto_accept: boolean;
  expires_at: string | null;
  expired: boolean;
  has_draft: boolean;
}

const mutation = () => ({ headers: { "Idempotency-Key": crypto.randomUUID() } });

export function LateGrantsTab({ id }: { id: number }) {
  const { t, language } = useLocale();
  const userFieldId = useId();
  const expiryId = useId();
  const autoAcceptId = useId();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<UserOption | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [autoAccept, setAutoAccept] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState<number | null>(null);
  const { data, error, loading, refetch } = useLiveQuery(
    (signal) => api.get<{ grants: LateGrant[] }>(`/api/applications/${id}/late-grants`, { signal }),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["applications", id, "late-grants"] },
  );

  async function search(query: string): Promise<UserOption[]> {
    const result = await api.get<{ users: UserOption[] }>(
      `/api/applications/${id}/late-grants/candidates?q=${encodeURIComponent(query)}`,
    );
    return result.users;
  }

  async function grant() {
    if (!user) return;
    setSaving(true);
    try {
      await api.put(
        `/api/applications/${id}/late-grants/${user.id}`,
        { auto_accept: autoAccept, expires_at: fromLocalInput(expiresAt) },
        mutation(),
      );
      close();
      toast.success(t("saved"), { compactTitle: t("lateGrantsTab") });
      await refetch();
    } catch (err) {
      showErrorToast(err, t("lateGrantAllow"));
    } finally {
      setSaving(false);
    }
  }

  function close() {
    setOpen(false);
    setUser(null);
    setExpiresAt("");
    setAutoAccept(false);
  }

  async function revoke(userId: number) {
    setRevoking(userId);
    try {
      await api.delete(`/api/applications/${id}/late-grants/${userId}`, mutation());
      await refetch();
    } catch (err) {
      showErrorToast(err, t("lateGrantRevoke"));
    } finally {
      setRevoking(null);
    }
  }

  const columns: Column<LateGrant>[] = [
    {
      id: "person",
      header: t("lateGrantAccountColumn"),
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium">
            {[row.name, row.surname].filter(Boolean).join(" ") || "—"}
          </div>
          <div className="text-muted-foreground truncate text-xs">{row.email}</div>
        </div>
      ),
    },
    {
      id: "outcome",
      header: t("lateGrantOutcomeColumn"),
      cell: (row) => (row.auto_accept ? t("lateGrantAutoAccept") : t("review")),
    },
    {
      id: "expires",
      header: t("lateGrantExpiresColumn"),
      cell: (row) =>
        row.expired ? (
          <StatusBadge tone="warning">{t("lateGrantExpired")}</StatusBadge>
        ) : row.expires_at ? (
          formatEventDate(row.expires_at, language, "dateTime")
        ) : (
          t("lateGrantNoExpiry")
        ),
    },
  ];

  const rowActions = (row: LateGrant) => [
    {
      id: "revoke",
      label: t("lateGrantRevoke"),
      icon: <ProhibitIcon aria-hidden="true" />,
      destructive: true,
      showLabel: true,
      loading: revoking === row.user_id,
      disabled: revoking !== null,
      onSelect: () => void revoke(row.user_id),
    },
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="type-subheading">{t("lateGrantsTab")}</h2>
        <Button onClick={() => setOpen(true)}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {t("lateGrantAllow")}
        </Button>
      </div>

      <Modal
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={t("lateGrantAllow")}
        footer={
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>
              {t("cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={!user} loading={saving}>
              {t("lateGrantAllow")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void grant();
          }}
        >
          <div className="space-y-2">
            <Label id={userFieldId}>{t("lateGrantAccountColumn")}</Label>
            <UserPicker
              aria-labelledby={userFieldId}
              value={user ? String(user.id) : ""}
              search={search}
              minQueryLength={2}
              onChange={(_, picked) => setUser(picked)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={expiryId}>{t("lateGrantExpiresColumn")}</Label>
            <DateTimeInput
              id={expiryId}
              value={expiresAt}
              onChange={setExpiresAt}
              nullOption={{ label: t("lateGrantNoExpiry") }}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor={autoAcceptId} className="font-normal">
              {t("lateGrantAutoAccept")}
            </Label>
            <Switch id={autoAcceptId} checked={autoAccept} onCheckedChange={setAutoAccept} />
          </div>
        </form>
      </Modal>

      <DataTable
        columns={columns}
        data={data?.grants ?? []}
        getRowId={(row) => String(row.user_id)}
        rowActions={rowActions}
        renderMobileRow={(row) => (
          <div className="flex items-start justify-between gap-2.5 px-2 py-3">
            <div className="min-w-0 space-y-1">
              {columns.map((column) => (
                <div key={column.id} className="wrap-anywhere text-sm">
                  {column.cell(row)}
                </div>
              ))}
            </div>
            <RowActions actions={rowActions(row)} slots={1} />
          </div>
        )}
        loading={loading && !data}
        error={
          error && !data
            ? {
                message: apiErrorText(error, t, t("lateGrantCouldNotLoad")),
                // A 4xx is deterministic, so retrying cannot help.
                onRetry:
                  error instanceof ApiError && error.status < 500 && error.status !== 429
                    ? undefined
                    : () => void refetch(),
              }
            : undefined
        }
        empty={{ title: t("lateGrantNone") }}
        pageSize={25}
      />
    </section>
  );
}
