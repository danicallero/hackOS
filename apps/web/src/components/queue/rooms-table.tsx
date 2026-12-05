"use client";

// The room administration grid (H29, H46): the small, high-frequency fields
// and enterprise assignments stay editable in place.

import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import {
  commitAndNavigateEditableTableCell,
  editableTableEditingNavigationDirection,
  editableTableNavigationDirection,
  handleEditableTableGridKeyDown,
  refocusEditableTableCell,
} from "@/components/common/editable-table-grid";
import { EmptyState } from "@/components/common/empty-state";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { RowActions } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useInlineEditState } from "@/hooks/use-inline-edit-state";
import { errorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { Room } from "@/lib/queue";
import type { EnterpriseSummary } from "@/lib/types";

const GRID_PREFIX = "room";

export type RoomPatch = { name?: string; location?: string | null };

function roomCellProps(roomId: number, column: string) {
  return {
    "data-room-cell": "true",
    "data-room-row": String(roomId),
    "data-room-column": column,
  } as const;
}

function roomFieldAria(t: ReturnType<typeof useLocale>["t"], field: string, value: string): string {
  return t("editTableFieldAria", { field, value: value || t("emptyValue") });
}

function EditableRoomTextCell({
  fieldLabel,
  value,
  placeholder,
  onSave,
}: {
  fieldLabel: string;
  value: string;
  placeholder?: string;
  onSave: (next: string) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const { editing, setEditing, draft, setDraft, saving, setSaving, inputRef } =
    useInlineEditState(value);

  async function commit(nextDraft = draft): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    try {
      const saved = await onSave(nextDraft);
      if (saved) setEditing(false);
      return saved;
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        onKeyDown={(event) =>
          handleEditableTableGridKeyDown(event, GRID_PREFIX, editableTableNavigationDirection)
        }
        data-room-focusable="true"
        data-room-activate="true"
        aria-label={roomFieldAria(t, fieldLabel, value)}
        className="button-interaction hover:bg-muted -mx-1 block w-full truncate rounded px-1 py-0.5 text-left"
      >
        {value || <span className="text-muted-foreground">{placeholder ?? "—"}</span>}
      </button>
    );
  }

  return (
    <div
      className="bg-popover border-border absolute inset-y-0 left-0 z-20 flex items-center rounded-md border shadow-md"
      style={{ width: "max(100%, 12rem)" }}
    >
      <Input
        size="sm"
        ref={inputRef}
        value={draft}
        disabled={saving}
        data-room-focusable="true"
        aria-label={t("editTableFieldAria", { field: fieldLabel, value: draft || t("emptyValue") })}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => void commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (editableTableEditingNavigationDirection(event)) {
            void commitAndNavigateEditableTableCell(
              event,
              GRID_PREFIX,
              () => commit(event.currentTarget.value),
              editableTableEditingNavigationDirection,
            );
            return;
          }
          const input = event.currentTarget;
          if (event.key === "Enter") {
            event.preventDefault();
            void commit(input.value).then(() => refocusEditableTableCell(input, GRID_PREFIX));
          } else if (event.key === "Escape") {
            setDraft(value);
            setEditing(false);
            refocusEditableTableCell(input, GRID_PREFIX);
          }
        }}
        className="w-full border-0 bg-transparent text-sm shadow-none"
      />
    </div>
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
  onOpenEdit: (roomId: number, trigger: HTMLButtonElement) => void;
  onOpenDelete: (room: Room) => void;
}) {
  const { t } = useLocale();

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table className="min-w-[23.5rem] table-fixed">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-14 pl-3 sm:w-[22%] sm:pl-4">{t("columnRoom")}</TableHead>
            <TableHead className="w-20 sm:w-auto">{t("locationLabel")}</TableHead>
            <TableHead className="sm:w-[34%]">{t("roomEnterpriseColumn")}</TableHead>
            <TableHead className="w-[5.25rem] sm:w-28">{t("statusColumn")}</TableHead>
            <TableHead className="sticky right-0 w-[4.75rem] bg-muted sm:w-28 text-right">
              <span className="sr-only">{t("actionsColumn")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {error ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={5} className="p-4">
                <ContextualError message={error} onRetry={onRetry} />
              </TableCell>
            </TableRow>
          ) : loading ? (
            Array.from({ length: 5 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder rows.
              <TableRow key={index} className="hover:bg-transparent">
                {Array.from({ length: 5 }, (_, cellIndex) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder cells.
                  <TableCell key={cellIndex}>
                    <Skeleton className="h-4 w-full max-w-40" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rooms.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={5} className="p-0">
                <div className="sticky left-0 w-full max-w-[calc(100vw-2rem)]">
                  <EmptyState title={emptyTitle} action={emptyAction} />
                </div>
              </TableCell>
            </TableRow>
          ) : (
            rooms.map((room) => (
              <TableRow key={room.id} className="group">
                <TableCell
                  className="relative pl-3 font-medium sm:pl-4"
                  {...roomCellProps(room.id, "name")}
                >
                  <EditableRoomTextCell
                    fieldLabel={t("columnRoom")}
                    value={room.name}
                    onSave={async (name) => onSave(room, { name: name.trim() })}
                  />
                </TableCell>
                <TableCell
                  className="relative text-muted-foreground"
                  {...roomCellProps(room.id, "location")}
                >
                  <EditableRoomTextCell
                    fieldLabel={t("locationLabel")}
                    value={room.location ?? ""}
                    placeholder={t("noLocationSet")}
                    onSave={async (location) => onSave(room, { location: location.trim() || null })}
                  />
                </TableCell>
                <TableCell>
                  <RoomEnterpriseCell
                    room={room}
                    enterprises={enterprises}
                    onAssign={onAssignEnterprise}
                  />
                </TableCell>
                <TableCell>
                  <StatusBadge tone={room.status === "active" ? "success" : "warning"}>
                    {room.status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
                  </StatusBadge>
                </TableCell>
                <TableCell className="sticky right-0 bg-background px-1 group-hover:bg-muted sm:pr-3">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t("editRoomAria", { room: room.name })}
                      onClick={(event) => onOpenEdit(room.id, event.currentTarget)}
                      className="max-sm:size-8 max-sm:p-0"
                    >
                      <PencilIcon aria-hidden="true" className="sm:hidden" />
                      <span className="max-sm:sr-only">{t("editRoom")}</span>
                    </Button>
                    <RowActions
                      menuOnly
                      menuLabel={t("roomActionsAria", { room: room.name })}
                      actions={[
                        {
                          id: "delete",
                          label: t("deleteRoom"),
                          icon: <TrashIcon aria-hidden="true" />,
                          destructive: true,
                          onSelect: () => onOpenDelete(room),
                        },
                      ]}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
