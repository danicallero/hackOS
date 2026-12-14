"use client";

// The room administration grid (H29, H46): the small, high-frequency fields
// and enterprise assignments stay editable in place.

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { InlineTextCell } from "@/components/common/editable-cells";
import {
  EDITABLE_ROW_ACTIONS_WIDTH,
  EditableRowActions,
} from "@/components/common/editable-row-actions";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { errorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { Room } from "@/lib/queue";
import type { EnterpriseSummary } from "@/lib/types";

const GRID = "room";

export type RoomPatch = { name?: string; location?: string | null };

function RoomStatus({ room }: { room: Room }) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={room.status === "active" ? "success" : "warning"}>
      {room.status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
    </StatusBadge>
  );
}

function RoomEnterpriseCell({
  room,
  enterprises,
  onAssign,
}: {
  room: Room;
  enterprises: EnterpriseSummary[];
  onAssign: (room: Room, enterpriseId: number | null) => Promise<void>;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labelId = `room-enterprise-inline-${room.id}`;

  return (
    <div className="max-w-56 space-y-2">
      <span id={labelId} className="sr-only">
        {t("editRoomAssignmentsAria", { room: room.name })}
      </span>
      <EntityCombobox
        options={[{ id: "", name: t("none") }, ...enterprises]}
        value={room.enterprise_id ? String(room.enterprise_id) : ""}
        getId={(enterprise) => enterprise.id}
        getLabel={(enterprise) => enterprise.name}
        aria-labelledby={labelId}
        searchPlaceholder={t("searchEnterprisesPlaceholder")}
        disabled={pending}
        className="h-8 border-transparent bg-transparent px-2 hover:border-border"
        onChange={async (value) => {
          const enterpriseId = value ? Number(value) : null;
          if (enterpriseId === (room.enterprise_id ?? null) || pending) return;
          setPending(true);
          setError(null);
          try {
            await onAssign(room, enterpriseId);
          } catch (err) {
            setError(errorText(err, t, t("couldNotAssignEnterprise")));
          } finally {
            setPending(false);
          }
        }}
      />
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

export function RoomsTable({
  rooms,
  enterprises,
  onAssignEnterprise,
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyAction,
  onSave,
  onOpenEdit,
  onOpenDelete,
}: {
  rooms: Room[];
  enterprises: EnterpriseSummary[];
  onAssignEnterprise: (room: Room, enterpriseId: number | null) => Promise<void>;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  emptyTitle: string;
  emptyAction: React.ReactNode;
  onSave: (room: Room, patch: RoomPatch) => Promise<boolean>;
  onOpenEdit: (roomId: number, trigger?: HTMLButtonElement) => void;
  onOpenDelete: (room: Room) => void;
}) {
  const { t } = useLocale();
  const editor = { grid: GRID, errorMessage: t("couldNotUpdateRoom"), errorTitle: t("saveRoom") };

  const columns: Column<Room>[] = [
    {
      id: "name",
      header: t("columnRoom"),
      width: "w-[22%]",
      headerClassName: "pl-4",
      className: "pl-4 font-medium",
      editable: true,
      cell: (room) => (
        <InlineTextCell
          {...editor}
          fieldLabel={t("columnRoom")}
          value={room.name}
          onSave={(name) => onSave(room, { name: name.trim() })}
        />
      ),
    },
    {
      id: "location",
      header: t("locationLabel"),
      className: "text-muted-foreground",
      editable: true,
      cell: (room) => (
        <InlineTextCell
          {...editor}
          fieldLabel={t("locationLabel")}
          value={room.location ?? ""}
          placeholder={t("noLocationSet")}
          onSave={(location) => onSave(room, { location: location.trim() || null })}
        />
      ),
    },
    {
      id: "enterprise",
      header: t("roomEnterpriseColumn"),
      width: "w-[30%]",
      editable: true,
      cell: (room) => (
        <RoomEnterpriseCell room={room} enterprises={enterprises} onAssign={onAssignEnterprise} />
      ),
    },
    {
      id: "status",
      header: t("statusColumn"),
      width: "w-24",
      cell: (room) => <RoomStatus room={room} />,
    },
  ];

  const deleteAction = (room: Room): RowAction => ({
    id: "delete",
    label: t("deleteRoom"),
    icon: <TrashIcon aria-hidden="true" />,
    destructive: true,
    onSelect: () => onOpenDelete(room),
  });

  return (
    <DataTable
      grid={GRID}
      columns={columns}
      data={rooms}
      getRowId={(room) => String(room.id)}
      loading={loading}
      error={error ? { message: error, onRetry } : undefined}
      empty={{ title: emptyTitle, action: emptyAction }}
      rowControl={{
        width: EDITABLE_ROW_ACTIONS_WIDTH,
        cell: (room) => (
          <EditableRowActions
            grid={GRID}
            name={room.name}
            onEdit={(trigger) => onOpenEdit(room.id, trigger)}
            actions={[deleteAction(room)]}
          />
        ),
      }}
      renderMobileRow={(room) => (
        <div className="px-1 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-sm font-semibold wrap-anywhere">{room.name}</span>
            <RowActions
              menuOnly
              menuLabel={t("rowActionsAria", { name: room.name })}
              actions={[
                {
                  id: "edit",
                  label: t("editRowAria", { name: room.name }),
                  icon: <PencilIcon aria-hidden="true" />,
                  onSelect: () => onOpenEdit(room.id),
                },
                deleteAction(room),
              ]}
            />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {room.location && (
              <span className="inline-flex min-w-0 items-center gap-1 wrap-anywhere">
                <MapPinIcon className="size-3.5 shrink-0" aria-label={t("locationLabel")} />
                {room.location}
              </span>
            )}
            {room.enterprise_name && (
              <span className="inline-flex min-w-0 items-center gap-1 wrap-anywhere">
                <BuildingsIcon
                  className="size-3.5 shrink-0"
                  aria-label={t("roomEnterpriseColumn")}
                />
                {room.enterprise_name}
              </span>
            )}
            <RoomStatus room={room} />
          </div>
        </div>
      )}
    />
  );
}
