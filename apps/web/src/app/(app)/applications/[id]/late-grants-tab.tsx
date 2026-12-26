"use client";

// H10, H12

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useId, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { DateTimeInput } from "@/components/common/datetime-input";
import { CheckboxRow } from "@/components/common/form-rows";
import { Modal } from "@/components/common/modal";
import { PageSection } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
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
  const userPickerId = useId();
  const expiryId = useId();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<UserOption | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [autoAccept, setAutoAccept] = useState(false);
  const [saving, setSaving] = useState(false);
  const [userMissing, setUserMissing] = useState(false);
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
    if (!user) {
      setUserMissing(true);
      document.getElementById(userPickerId)?.focus();
      return;
    }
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
    setUserMissing(false);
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
          <div className="truncate type-row-title">
            {[row.name, row.surname].filter(Boolean).join(" ")}
          </div>
          <div className="truncate type-meta">{row.email}</div>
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
    <PageSection
      prominent
      namedBy="index"
      title={t("lateGrantsTab")}
      action={
        <Button variant="outline" onClick={() => setOpen(true)}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {t("lateGrantAllow")}
        </Button>
      }
    >
      <Modal
        open={open}
        pending={saving}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={t("lateGrantAllow")}
        footer={
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>
              {t("cancel")}
            </Button>
            <Button type="submit" form={formId} loading={saving}>
              {t("lateGrantAllow")}
            </Button>
          </>
        }
      >
        <form
          noValidate
          id={formId}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void grant();
          }}
        >
          <div className="space-y-2">
            <Label id={userFieldId} required>
              {t("lateGrantAccountColumn")}
            </Label>
            <UserPicker
              id={userPickerId}
              aria-labelledby={userFieldId}
              aria-required
              aria-invalid={userMissing}
              aria-describedby={userMissing ? `${userPickerId}-error` : undefined}
              value={user ? String(user.id) : ""}
              search={search}
              minQueryLength={2}
              onChange={(_, picked) => {
                setUser(picked);
                setUserMissing(false);
              }}
            />
            {userMissing && (
              <FieldError id={`${userPickerId}-error`}>{t("fieldRequired")}</FieldError>
            )}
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
          <CheckboxRow
            label={t("lateGrantAutoAccept")}
            checked={autoAccept}
            onCheckedChange={setAutoAccept}
          />
        </form>
      </Modal>

      <DataTable
        label={t("lateGrantsTab")}
        columns={columns}
        data={data?.grants ?? []}
        getRowId={(row) => String(row.user_id)}
        rowName={(row) => [row.name, row.surname].filter(Boolean).join(" ") || row.email}
        rowActions={rowActions}
        renderMobileRow={(row) => (
          <div className="flex items-start justify-between gap-3 px-2 py-3">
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
                title: t("lateGrantCouldNotLoad"),
                cause: error,
                onRetry: () => refetch(),
              }
            : undefined
        }
        empty={{ title: t("lateGrantNone"), art: "contacts" }}
        pageSize={25}
      />
    </PageSection>
  );
}
