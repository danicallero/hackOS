"use client";

// H50 announcement administration: create/edit/delete, recipients, publish/expiry
// window and current/scheduled/expired status. Gated by announcements:manage;
// consumes the CRUD API in apps/api/src/modules/notifications/routes/announcements.ts.

import { announcementLacksDestination, announcementToForm } from "@hackos/shared/announcement-form";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import type { RowAction } from "@/components/common/row-actions";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import type { UserOption } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { useHeldList } from "@/hooks/use-held-list";
import { useListSearch } from "@/hooks/use-list-search";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import type { Announcement, AnnouncementInput } from "@/lib/notifications";
import { notificationsApi } from "@/lib/notifications";
import { matchesSearch } from "@/lib/search-text";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Tone } from "@/lib/tones";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { AnnouncementFormModal, EMPTY_ANNOUNCEMENT_FORM } from "./announcement-form";
import { TestEmailModal } from "./test-email-modal";

type AnnouncementStatus = "scheduled" | "live" | "expired";

function announcementStatus(a: Announcement): AnnouncementStatus {
  const now = Date.now();
  if (a.expires_at && new Date(a.expires_at).getTime() <= now) return "expired";
  if (a.publish_at && new Date(a.publish_at).getTime() > now) return "scheduled";
  return "live";
}

const STATUS_TONE: Record<AnnouncementStatus, Tone> = {
  scheduled: "warning",
  live: "success",
  expired: "neutral",
};

function statusLabel(status: AnnouncementStatus, t: Translate): string {
  const map: Record<AnnouncementStatus, string> = {
    scheduled: t("dataStatusScheduled"),
    live: t("statusLive"),
    expired: t("statusExpired"),
  };
  return map[status];
}

type DeliveryState = "delivered" | "sending" | "notSent" | "none";

function deliveryState(a: Announcement): DeliveryState {
  if (!a.notify_users) return "none";
  if (a.fanned_out_at) return "delivered";
  return announcementStatus(a) === "scheduled" ? "notSent" : "sending";
}

function deliveryLabel(state: Exclude<DeliveryState, "none">, t: Translate): string {
  const map: Record<Exclude<DeliveryState, "none">, string> = {
    delivered: t("deliveryDelivered"),
    sending: t("deliverySending"),
    notSent: t("deliveryNotSent"),
  };
  return map[state];
}

const publishedAt = (a: Announcement) => a.publish_at ?? a.created_at;

function AnnouncementStatusBadge({ announcement }: { announcement: Announcement }) {
  const { t } = useLocale();
  const status = announcementStatus(announcement);
  if (status !== "expired" && announcementLacksDestination(announcement))
    return <StatusBadge tone="warning">{t("announcementNoDestination")}</StatusBadge>;
  return <StatusBadge tone={STATUS_TONE[status]}>{statusLabel(status, t)}</StatusBadge>;
}

function Delivery({ announcement }: { announcement: Announcement }) {
  const { t } = useLocale();
  const state = deliveryState(announcement);
  // docs/ui-standard.md §3: no notification leaves the cell blank.
  if (state === "none") return null;
  return (
    <span className="inline-flex items-center gap-(--space-related)">
      {state === "delivered" ? (
        <CheckCircleIcon className="text-success size-3.5" aria-hidden="true" />
      ) : (
        <ClockIcon className="text-muted-foreground size-3.5" aria-hidden="true" />
      )}
      {deliveryLabel(state, t)}
    </span>
  );
}

export default function AnnouncementsPage() {
  const { t, language } = useLocale();
  const canManage = useCan(CAPABILITIES.ANNOUNCEMENTS_MANAGE);
  const canSendEmail = useCan(CAPABILITIES.NOTIFICATIONS_SEND);
  const isMobile = useIsMobile();
  const search = useListSearch();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Announcement | null>(null);
  const { open: deleteOpen, value: deleted, key: deleteKey } = useOverlayPresence(deleting);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Announcement | null>(null);
  const { open: editOpen, value: edited, key: editKey } = useOverlayPresence(editingItem);

  // Soft, in-place refresh when another admin publishes/edits/deletes an
  // announcement elsewhere (H50). A failed background refetch keeps the list (#1012).
  const {
    data,
    error,
    loading,
    stale,
    refetch: load,
  } = useLiveQuery(
    async () => (await notificationsApi.listAnnouncements()).items,
    REALTIME_SCOPES.PUBLIC_CONTENT,
    [EVENTS.DATA_CHANGED],
    { resourceKey: ["announcements", "list"], enabled: canManage },
  );
  const items = data ?? [];
  const loadError =
    error && (data === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadAnnouncements"))
      : null;

  async function openEdit(item: Announcement) {
    try {
      const full = await notificationsApi.getAnnouncement(item.id);
      setEditingItem(full);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotLoadAnnouncements")), t("announcements"));
    }
  }

  async function remove(item: Announcement) {
    setBusy(true);
    setDeleteError(null);
    try {
      await notificationsApi.deleteAnnouncement(item.id);
      toast.success(t("announcementDeleted"), { compactTitle: t("deleteAnnouncementAria") });
      setDeleting(null);
      load();
    } catch (err) {
      const message = apiErrorText(err, t, t("couldNotDeleteAnnouncement"));
      setDeleteError(message);
      toast.error(message, t("deleteAnnouncementAria"));
    } finally {
      setBusy(false);
    }
  }

  // H55: an edit that stops matching the search keeps its row.
  const held = useHeldList(
    items.filter((a) => matchesSearch(`${a.title} ${a.body}`, search.query)),
    (a) => a.id,
    { scope: search.query, source: items },
  );

  if (!canManage) {
    return <AccessDenied ask={t("announcementsDeniedDesc")} />;
  }

  const columns: Column<Announcement>[] = [
    {
      id: "title",
      header: t("colAnnouncement"),
      sortValue: (a) => a.title.toLowerCase(),
      cell: (a) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{a.title}</p>
          <p {...ROW_META}>{a.body}</p>
        </div>
      ),
    },
    {
      id: "status",
      header: t("statusColumn"),
      sortValue: (a) => announcementStatus(a),
      width: "w-36",
      cell: (a) => <AnnouncementStatusBadge announcement={a} />,
    },
    {
      id: "published",
      header: t("publishDate"),
      sortValue: publishedAt,
      width: "w-44",
      className: "tabular-nums",
      cell: (a) => formatEventDate(publishedAt(a), language, "dateTime"),
    },
    {
      id: "ends",
      header: t("endsLabel"),
      sortValue: (a) => a.expires_at ?? "~",
      attribute: (a) => a.expires_at,
      width: "w-44",
      className: "tabular-nums",
      cell: (a) => a.expires_at && formatEventDate(a.expires_at, language, "dateTime"),
    },
    {
      id: "delivery",
      header: t("colDelivery"),
      sortValue: (a) => deliveryState(a),
      width: "w-40",
      className: "@max-5xl:hidden",
      headerClassName: "@max-5xl:hidden",
      cell: (a) => <Delivery announcement={a} />,
    },
  ];

  const editAction = (a: Announcement) =>
    announcementStatus(a) === "scheduled" ? () => void openEdit(a) : undefined;
  const deleteAction = (a: Announcement): RowAction => ({
    id: "delete",
    label: t("deleteAnnouncementAria"),
    icon: <TrashIcon aria-hidden="true" />,
    destructive: true,
    onSelect: () => {
      setDeleteError(null);
      setDeleting(a);
    },
  });
  const openCreate = () => setCreateOpen(true);

  return (
    <PageLayout width="workspace">
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <PageHeader
        title={t("announcements")}
        primaryAction={
          !isMobile && (
            <Button onClick={openCreate}>
              <PlusIcon aria-hidden="true" className="size-4" />
              {t("newAnnouncement")}
            </Button>
          )
        }
        secondaryActions={canSendEmail ? <TestEmailModal /> : undefined}
        mobileAction={
          <IconButton label={t("newAnnouncement")} onClick={openCreate}>
            <PlusIcon aria-hidden="true" />
          </IconButton>
        }
      />

      <div className="space-y-4">
        <ListToolbar
          search={{
            label: t("searchAnnouncementsPlaceholder"),
            value: search.value,
            onValueChange: search.setValue,
          }}
        />
        <DataTable
          tableClassName="min-w-[40rem]"
          columns={columns}
          data={held.items}
          getRowId={(a) => String(a.id)}
          skeletonMeta
          loading={loading}
          error={loadError ? { message: loadError, onRetry: () => load() } : undefined}
          filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
          pageSize={15}
          rowName={(a) => a.title}
          rowActions={(a) => {
            const edit = editAction(a);
            return [
              ...(edit
                ? [
                    {
                      id: "edit",
                      label: t("editAnnouncement"),
                      icon: <PencilIcon aria-hidden="true" />,
                      onSelect: edit,
                    },
                  ]
                : []),
              deleteAction(a),
            ];
          }}
          renderMobileRow={(a) => {
            const edit = editAction(a);
            return (
              <MobileRow
                title={a.title}
                name={a.title}
                actions={[
                  ...(edit
                    ? [
                        {
                          id: "edit",
                          label: t("editAnnouncement"),
                          icon: <PencilIcon aria-hidden="true" />,
                          onSelect: edit,
                        },
                      ]
                    : []),
                  deleteAction(a),
                ]}
              >
                <p className="line-clamp-2 w-full text-sm">{a.body}</p>
                <AnnouncementStatusBadge announcement={a} />
                <span className="tabular-nums">
                  {formatEventDate(publishedAt(a), language, "dateTime")}
                </span>
                {a.expires_at && (
                  <span className="tabular-nums">
                    {t("endsLabel")}: {formatEventDate(a.expires_at, language, "dateTime")}
                  </span>
                )}
                <Delivery announcement={a} />
              </MobileRow>
            );
          }}
          empty={{ title: t("noAnnouncementsYet"), art: "megaphone" }}
        />
      </div>

      {deleted && (
        <AlertModal
          key={deleteKey}
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteError(null);
              setDeleting(null);
            }
          }}
          title={t("deleteThisAnnouncement")}
          description={t("willStopAppearing", { title: deleted.title })}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteAction")}
          destructive
          pending={busy}
          onConfirm={() => remove(deleted)}
        >
          <div className="space-y-4">
            {deleteError && <ContextualError message={deleteError} />}
            <p className="text-muted-foreground text-sm">{t("cantBeUndone")}</p>
          </div>
        </AlertModal>
      )}

      <AnnouncementFormModal
        key="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("newAnnouncement")}
        initial={EMPTY_ANNOUNCEMENT_FORM}
        submitLabel={t("publishAnnouncement")}
        onSubmit={async (values: AnnouncementInput) => {
          await notificationsApi.createAnnouncement(values);
          toast.success(t("announcementCreated"), { compactTitle: t("toastCreateAnnouncement") });
          setCreateOpen(false);
          load();
        }}
      />

      {edited && (
        <AnnouncementFormModal
          key={editKey}
          open={editOpen}
          onOpenChange={(open) => {
            if (!open) setEditingItem(null);
          }}
          title={t("editAnnouncement")}
          initial={announcementToForm(edited)}
          initialRecipients={(edited.recipients ?? []) as UserOption[]}
          submitLabel={t("saveChanges")}
          onSubmit={async (values: AnnouncementInput) => {
            await notificationsApi.updateAnnouncement(edited.id, values);
            toast.success(t("announcementUpdated"), { compactTitle: t("publishAnnouncement") });
            setEditingItem(null);
            load();
          }}
        />
      )}
    </PageLayout>
  );
}
