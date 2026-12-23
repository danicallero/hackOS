"use client";

// H29, H46. docs/ui-standard.md §3: nothing is edited in a row.

import { resolveRoom } from "@hackos/shared/localized-text";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { type Column, DataTable } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { PlainButton } from "@/components/common/plain-button";
import type { RowAction } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";
import type { Room } from "@/lib/queue";

function RoomStatus({ room }: { room: Room }) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={room.status === "active" ? "success" : "warning"}>
      {room.status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
    </StatusBadge>
  );
}

export function RoomsTable({
  rooms,
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyAction,
  onOpenEdit,
  onOpenDelete,
}: {
  rooms: Room[];
  loading: boolean;
  error: string | null;
  onRetry: () => Promise<unknown>;
  emptyTitle: string;
  emptyAction: React.ReactNode;
  onOpenEdit: (roomId: number) => void;
  onOpenDelete: (room: Room) => void;
}) {
  const { t, language } = useLocale();
  const localized = rooms.map((room) => resolveRoom(room, language));
  const stored = (id: number) => rooms.find((room) => room.id === id) as Room;

  const columns: Column<Room>[] = [
    {
      id: "name",
      header: t("columnRoom"),
      sortValue: (room) => room.name.toLowerCase(),
      className: "type-row-title",
      cell: (room) => <span className="block truncate">{room.name}</span>,
    },
    {
      id: "location",
      header: t("locationLabel"),
      sortValue: (room) => room.location ?? "",
      attribute: (room) => room.location,
      className: "text-muted-foreground",
      cell: (room) => room.location,
    },
    {
      id: "enterprise",
      header: t("roomEnterpriseColumn"),
      sortValue: (room) => room.enterprise_name ?? "",
      attribute: (room) => room.enterprise_name,
      cell: (room) => room.enterprise_name,
    },
    {
      id: "status",
      header: t("statusColumn"),
      width: "w-28",
      sortValue: (room) => room.status,
      cell: (room) => <RoomStatus room={room} />,
    },
  ];

  const deleteAction = (room: Room): RowAction => ({
    id: "delete",
    label: t("deleteRoom"),
    icon: <TrashIcon aria-hidden="true" />,
    destructive: true,
    onSelect: () => onOpenDelete(stored(room.id)),
  });

  return (
    <DataTable
      label={t("rooms")}
      columns={columns}
      data={localized}
      getRowId={(room) => String(room.id)}
      onRowClick={(room) => onOpenEdit(room.id)}
      hideConstantColumns
      loading={loading}
      error={error ? { title: t("couldNotLoadQueueSetup"), cause: error, onRetry } : undefined}
      empty={{ title: emptyTitle, art: "list", action: emptyAction }}
      rowName={(room) => room.name}
      rowActions={(room) => [deleteAction(room)]}
      renderMobileRow={(room) => (
        <MobileRow
          title={
            <PlainButton type="button" className="text-left" onClick={() => onOpenEdit(room.id)}>
              {room.name}
            </PlainButton>
          }
          name={room.name}
          actions={[deleteAction(room)]}
        >
          {room.location && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPinIcon className="size-3.5 shrink-0" aria-label={t("locationLabel")} />
              {room.location}
            </span>
          )}
          {room.enterprise_name && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <BuildingsIcon className="size-3.5 shrink-0" aria-label={t("roomEnterpriseColumn")} />
              {room.enterprise_name}
            </span>
          )}
          <RoomStatus room={room} />
        </MobileRow>
      )}
    />
  );
}
