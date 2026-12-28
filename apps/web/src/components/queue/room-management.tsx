"use client";

// H29, H46.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveRoom } from "@hackos/shared/localized-text";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { RoomFormPanel, type RoomFormValues } from "@/components/queue/room-form-panel";
import { useRoomSwitch } from "@/components/queue/room-switch";
import { RoomsTable } from "@/components/queue/rooms-table";
import { Button } from "@/components/ui/button";
import { useLiveReload } from "@/hooks/use-live-reload";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  createRoom,
  deleteRoom,
  listEnterprises,
  listRooms,
  type Room,
  updateRoom,
} from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

export function RoomManagement({
  embedded = false,
  actionHost,
}: {
  embedded?: boolean;
  actionHost?: HTMLDivElement | null;
}) {
  const { t, language } = useLocale();
  const { can } = useSessionContext();
  const canAdmin = can(CAPABILITIES.QUEUE_ADMIN);
  const offerTranslations = useOfferTranslations();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [enterprises, setEnterprises] = useState<EnterpriseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const hasLoadedRef = useRef(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const panelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [editing, setEditing] = useState<{ room: Room | null } | null>(null);
  const panel = useOverlayPresence(editing);
  const [roomToDelete, setRoomToDelete] = useState<Room | null>(null);
  const deletion = useOverlayPresence(roomToDelete);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canAdmin) return;
    try {
      const [roomRows, enterpriseRows] = await Promise.all([listRooms(), listEnterprises()]);
      hasLoadedRef.current = true;
      setLoadError(null);
      setRooms(roomRows);
      setEnterprises(enterpriseRows);
    } catch (err) {
      if (hasLoadedRef.current)
        toast.error(apiErrorText(err, t, t("couldNotLoadRoomAdminData")), t("rooms"));
      else setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [canAdmin, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveReload(
    REALTIME_SCOPES.QUEUE,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
    load,
  );

  const { switchRoom, busyRoomId, question } = useRoomSwitch(() => void load());

  const openPanel = (room: Room | null, trigger: Element | null) => {
    panelTriggerRef.current = trigger instanceof HTMLButtonElement ? trigger : null;
    setEditing({ room });
  };

  const saveRoom = async (room: Room | null, { name, location, enterpriseId }: RoomFormValues) => {
    const chosen = enterpriseId ? Number(enterpriseId) : null;
    const body = {
      nameI18n: name,
      locationI18n: location,
      ...(chosen !== (room?.enterprise_id ?? null) && { enterpriseId: chosen }),
    };
    const saved = room ? await updateRoom(room.id, body) : await createRoom(body);
    toast.success(t(room ? "roomUpdated" : "roomCreated"), {
      compactTitle: t(room ? "saveRoom" : "createRoom"),
    });
    setEditing(null);
    void load();
    offerTranslations({
      type: "room",
      id: saved.id,
      content: { name: saved.name_i18n, location: saved.location_i18n },
      onApproved: () => void load(),
    });
  };

  const removeRoom = async () => {
    if (!roomToDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteRoom(roomToDelete.id);
      setRooms((current) => current.filter((room) => room.id !== roomToDelete.id));
      setRoomToDelete(null);
      toast.success(t("roomDeleted"), { compactTitle: t("deleteRoom") });
    } catch (err) {
      setDeleteError(apiErrorText(err, t, t("couldNotDeleteRoom")));
    } finally {
      setDeleting(false);
    }
  };

  if (!canAdmin) return <AccessDenied ask={t("roomAdminDeniedDesc")} />;

  const createAction = (
    <Button onClick={(event) => openPanel(null, event.currentTarget)}>
      <PlusIcon className="size-4" aria-hidden="true" />
      {t("createRoom")}
    </Button>
  );

  return (
    // docs/design/ui-standard.md §1, T1s: no search.
    <PageLayout width="workspace">
      {embedded ? (
        actionHost && createPortal(createAction, actionHost)
      ) : (
        <PageHeader title={t("roomConfigurationTitle")} primaryAction={createAction} />
      )}

      <RoomsTable
        rooms={rooms}
        loading={loading}
        error={loadError}
        onRetry={load}
        onOpenEdit={(room) => openPanel(room, document.activeElement)}
        onOpenDelete={(room) => {
          setDeleteError(null);
          setRoomToDelete(room);
        }}
        onSwitch={switchRoom}
        switchingId={busyRoomId}
      />
      {question}

      <AlertModal
        open={deletion.open}
        onOpenChange={(open) => {
          if (!open) setRoomToDelete(null);
        }}
        title={t("deleteRoomQuestion", {
          room: deletion.value ? resolveRoom(deletion.value, language).name : "",
        })}
        description={t("deleteRoomDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteRoom")}
        destructive
        pending={deleting}
        onConfirm={() => void removeRoom()}
      >
        {deleteError && <ContextualError message={deleteError} />}
      </AlertModal>

      {panel.value && (
        <RoomFormPanel
          key={panel.key}
          open={panel.open}
          room={panel.value.room}
          enterprises={enterprises}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          onCloseAutoFocus={(event) => {
            if (panelTriggerRef.current?.isConnected) {
              event.preventDefault();
              panelTriggerRef.current.focus();
            }
          }}
          onSubmit={(values) => saveRoom(panel.value?.room ?? null, values)}
        />
      )}
    </PageLayout>
  );
}
