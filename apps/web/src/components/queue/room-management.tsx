"use client";

// Queue admin surface for rooms and assignments (H29, H46).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { RoomFormPanel, type RoomFormValues } from "@/components/queue/room-form-panel";
import { type RoomPatch, RoomsTable } from "@/components/queue/rooms-table";
import { Button } from "@/components/ui/button";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useIsMobile } from "@/hooks/use-mobile";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  assignRoomEnterprise,
  createRoom,
  deleteRoom,
  getRoomAssignments,
  listEnterprises,
  listRooms,
  type Room,
  type RoomAssignments,
  removeRoomEnterprise,
  updateRoom,
} from "@/lib/queue";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

export function filterRoomsBySearch(rooms: Room[], query: string, statusFilter: string): Room[] {
  const normalizedQuery = normalizeSearchText(query);
  return rooms.filter((room) => {
    const matchesStatus = statusFilter === "all" || room.status === statusFilter;
    const matchesQuery =
      !normalizedQuery ||
      normalizeSearchText(
        `${room.name} ${room.location ?? ""} ${room.enterprise_name ?? ""} ${room.id}`,
      ).includes(normalizedQuery);
    return matchesStatus && matchesQuery;
  });
}

export function RoomManagement({
  embedded = false,
  mobileActionHost,
}: {
  embedded?: boolean;
  mobileActionHost?: HTMLDivElement | null;
}) {
  const isMobile = useIsMobile();
  const { t } = useLocale();
  const { can } = useSessionContext();
  const canAdmin = can(CAPABILITIES.QUEUE_ADMIN);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [assignments, setAssignments] = useState<Record<number, RoomAssignments | null>>({});
  const [enterprises, setEnterprises] = useState<EnterpriseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const hasLoadedRef = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [roomDetailsError, setRoomDetailsError] = useState<string | null>(null);
  const panelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [panelMode, setPanelMode] = useState<"create" | "edit" | null>(null);
  const panel = useOverlayPresence(panelMode);
  const [roomToDelete, setRoomToDelete] = useState<Room | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const selectedRoom = useMemo(
    () => rooms.find((room) => room.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );
  const selectedRoomAssignments = selectedRoom ? (assignments[selectedRoom.id] ?? null) : null;

  const load = useCallback(async () => {
    if (!canAdmin) {
      setLoading(false);
      return;
    }
    if (!hasLoadedRef.current) setLoading(true);
    setLoadError(null);
    try {
      const [roomRows, enterpriseRows] = await Promise.all([listRooms(), listEnterprises()]);
      hasLoadedRef.current = true;
      setRooms(roomRows);
      setEnterprises(enterpriseRows);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setLoadError(null);
        setRooms([]);
      } else {
        const message = apiErrorText(err, t, t("couldNotLoadRoomAdminData"));
        setLoadError(message);
        toast.error(message, t("rooms"));
      }
    } finally {
      setLoading(false);
    }
  }, [canAdmin, t]);

  const loadRoomDetails = useCallback(
    async (roomId: number) => {
      setRoomDetailsError(null);
      try {
        const roomAssignments = await getRoomAssignments(roomId);
        setAssignments((current) => ({ ...current, [roomId]: roomAssignments }));
      } catch (err) {
        const message = apiErrorText(err, t, t("couldNotLoadRoomDetails"));
        setRoomDetailsError(message);
        toast.error(message, t("rooms"));
      }
    },
    [t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (panelMode !== "edit" || selectedRoomId === null) return;
    void loadRoomDetails(selectedRoomId);
  }, [loadRoomDetails, panelMode, selectedRoomId]);

  // A live refresh should never reset the editor's in-progress name/location.
  const editingRef = useRef(false);
  useEffect(() => {
    editingRef.current = panelMode === "edit";
  }, [panelMode]);

  useLiveReload(
    REALTIME_SCOPES.QUEUE,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
    () => {
      if (!editingRef.current) void load();
    },
  );

  const openCreatePanel = (trigger: HTMLButtonElement) => {
    panelTriggerRef.current = trigger;
    setSelectedRoomId(null);
    setRoomDetailsError(null);
    setPanelMode("create");
  };

  const openEditPanel = (roomId: number, trigger?: HTMLButtonElement) => {
    panelTriggerRef.current = trigger ?? null;
    setSelectedRoomId(roomId);
    setRoomDetailsError(null);
    setPanelMode("edit");
  };

  const closePanel = () => {
    setPanelMode(null);
    setSelectedRoomId(null);
    setRoomDetailsError(null);
  };

  const saveInlineRoom = useCallback(
    async (room: Room, patch: RoomPatch): Promise<boolean> => {
      if (patch.name !== undefined && !patch.name.trim()) {
        toast.error(t("roomNameRequired"), t("saveRoom"));
        return false;
      }
      try {
        const updated = await updateRoom(room.id, patch);
        setRooms((current) =>
          current.map((currentRoom) =>
            currentRoom.id === room.id ? { ...currentRoom, ...updated } : currentRoom,
          ),
        );
        return true;
      } catch (err) {
        toast.error(apiErrorText(err, t, t("couldNotUpdateRoom")), t("saveRoom"));
        return false;
      }
    },
    [t],
  );

  const submitRoomPanel = async (values: RoomFormValues) => {
    if (panelMode === "create") {
      const created = await createRoom({ name: values.name, location: values.location || null });
      let assignmentError: string | null = null;
      if (values.enterpriseId) {
        try {
          await assignRoomEnterprise(created.id, Number(values.enterpriseId));
        } catch (err) {
          assignmentError = apiErrorText(err, t, t("couldNotAssignEnterprise"));
        }
      }
      toast.success(t("roomCreated"), { compactTitle: t("createRoom") });
      closePanel();
      await load();
      if (assignmentError) toast.error(assignmentError, t("toastAssignCompany"));
      return;
    }

    if (!selectedRoom) return;
    const updated = await updateRoom(selectedRoom.id, {
      name: values.name,
      location: values.location || null,
    });
    setRooms((current) =>
      current.map((room) => (room.id === selectedRoom.id ? { ...room, ...updated } : room)),
    );
    toast.success(t("roomUpdated"), { compactTitle: t("saveRoom") });
    closePanel();
  };

  const assignEnterprise = async (room: Room, enterpriseId: number | null) => {
    if (enterpriseId === null) await removeRoomEnterprise(room.id);
    else await assignRoomEnterprise(room.id, enterpriseId);
    const enterprise = enterprises.find((item) => item.id === enterpriseId);
    setRooms((current) =>
      current.map((item) =>
        item.id === room.id
          ? { ...item, enterprise_id: enterpriseId, enterprise_name: enterprise?.name ?? null }
          : item,
      ),
    );
    setAssignments((current) => ({ ...current, [room.id]: null }));
    if (selectedRoomId === room.id) await loadRoomDetails(room.id);
  };

  const setRoomEnterprise = async (enterpriseId: number) => {
    if (selectedRoom) await assignEnterprise(selectedRoom, enterpriseId);
  };

  const clearRoomEnterprise = async () => {
    if (selectedRoom) await assignEnterprise(selectedRoom, null);
  };

  const removeRoom = async () => {
    if (!roomToDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteRoom(roomToDelete.id);
      setRooms((current) => current.filter((room) => room.id !== roomToDelete.id));
      setAssignments((current) => {
        const next = { ...current };
        delete next[roomToDelete.id];
        return next;
      });
      setRoomToDelete(null);
      toast.success(t("roomDeleted"), { compactTitle: t("deleteRoom") });
    } catch (err) {
      setDeleteError(apiErrorText(err, t, t("couldNotDeleteRoom")));
    } finally {
      setDeleting(false);
    }
  };

  const filteredRooms = useMemo(
    () => filterRoomsBySearch(rooms, query, statusFilter),
    [query, rooms, statusFilter],
  );

  const hasFilters = Boolean(query.trim()) || statusFilter !== "all";
  const emptyAction = hasFilters ? (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        setQuery("");
        setStatusFilter("all");
      }}
    >
      {t("clearFilters")}
    </Button>
  ) : null;

  if (!canAdmin) return <AccessDenied ask={t("roomAdminDeniedDesc")} />;

  const mobileCreateAction = (
    <IconButton label={t("createRoom")} onClick={(event) => openCreatePanel(event.currentTarget)}>
      <PlusIcon aria-hidden="true" />
    </IconButton>
  );

  return (
    <PageLayout width="workspace">
      {embedded ? (
        mobileActionHost && createPortal(mobileCreateAction, mobileActionHost)
      ) : (
        <PageHeader title={t("roomConfigurationTitle")} mobileAction={mobileCreateAction} />
      )}

      <div className="space-y-4">
        <ListToolbar
          stackActionsWhenNarrow
          feedback={
            <p role="status" className="sr-only">
              {!loading && !loadError && t("tableResultCount", { count: filteredRooms.length })}
            </p>
          }
          actions={
            !isMobile && (
              <Button onClick={(event) => openCreatePanel(event.currentTarget)}>
                <PlusIcon className="size-4" aria-hidden="true" />
                {t("createRoom")}
              </Button>
            )
          }
          search={{
            id: "room-search",
            label: t("filterRooms"),
            placeholder: t(isMobile ? "searchRoomsPlaceholder" : "filterRoomsPlaceholder"),
            value: query,
            onValueChange: setQuery,
          }}
          filters={[
            {
              id: "status",
              label: t("statusColumn"),
              icon: PauseIcon,
              type: "single",
              value: statusFilter,
              resetValue: "all",
              onChange: setStatusFilter,
              options: [
                { value: "all", label: t("allRoomStatuses") },
                { value: "active", label: t("roomStatusActive") },
                { value: "paused", label: t("roomStatusPaused") },
              ],
            },
          ]}
        />

        <RoomsTable
          rooms={filteredRooms}
          enterprises={enterprises}
          onAssignEnterprise={assignEnterprise}
          loading={loading && !hasLoadedRef.current}
          error={loadError}
          onRetry={() => void load()}
          emptyTitle={hasFilters ? t("noMatchingRooms") : t("noRoomsConfigured")}
          emptyAction={emptyAction}
          onSave={saveInlineRoom}
          onOpenEdit={openEditPanel}
          onOpenDelete={(room) => {
            setDeleteError(null);
            setRoomToDelete(room);
          }}
        />
      </div>

      <AlertModal
        open={roomToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setRoomToDelete(null);
        }}
        title={t("deleteRoom")}
        description={t("deleteRoomDesc", { room: roomToDelete?.name ?? "" })}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteRoom")}
        destructive
        pending={deleting}
        onConfirm={() => void removeRoom()}
      >
        {deleteError && (
          <p role="alert" className="text-sm text-destructive">
            {deleteError}
          </p>
        )}
      </AlertModal>

      {panel.value && (
        <RoomFormPanel
          key={panel.key}
          open={panel.open}
          mode={panel.value}
          room={selectedRoom}
          assignments={selectedRoomAssignments}
          enterprises={enterprises}
          detailsError={roomDetailsError}
          onRetryDetails={() => {
            if (selectedRoom) void loadRoomDetails(selectedRoom.id);
          }}
          onOpenChange={(open) => {
            if (!open) closePanel();
          }}
          onCloseAutoFocus={(event) => {
            if (panelTriggerRef.current?.isConnected) {
              event.preventDefault();
              panelTriggerRef.current.focus();
            }
          }}
          onSubmit={submitRoomPanel}
          onSetEnterprise={setRoomEnterprise}
          onClearEnterprise={clearRoomEnterprise}
        />
      )}
    </PageLayout>
  );
}
