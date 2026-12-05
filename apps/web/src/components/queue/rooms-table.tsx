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
        className="button-interaction hover:bg-muted -mx-1 block w-full rounded @2xl:truncate @max-2xl:whitespace-normal @max-2xl:wrap-anywhere @max-2xl:min-h-8 px-1 py-0.5 text-left"
      >
        {value || <span className="text-muted-foreground">{placeholder ?? "—"}</span>}
      </button>
    );
  }

  return (
    <div className="bg-popover border-border absolute inset-y-0 left-0 z-20 flex items-center rounded-md border shadow-md @2xl:w-[max(100%,12rem)] @max-2xl:w-full">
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
    <div className="min-w-0 space-y-2 @2xl:max-w-56">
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
        className="h-auto min-h-8 border-transparent bg-transparent px-2 hover:border-border @max-2xl:[&>span]:whitespace-normal @max-2xl:[&>span]:wrap-anywhere"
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

  return (
    <div className="@container overflow-hidden rounded-lg border">
      <Table role="table" className="table-fixed @max-2xl:block">
        <TableHeader className="bg-muted @max-2xl:sr-only">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[22%] pl-4">{t("columnRoom")}</TableHead>
            <TableHead>{t("locationLabel")}</TableHead>
            <TableHead className="w-[30%]">{t("roomEnterpriseColumn")}</TableHead>
            <TableHead className="w-24">{t("statusColumn")}</TableHead>
            <TableHead className="w-28 text-right">
              <span className="sr-only">{t("actionsColumn")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup" className="@max-2xl:block">
          {error ? (
            <TableRow className="hover:bg-transparent @max-2xl:block">
              <TableCell colSpan={5} className="p-4 @max-2xl:block">
                <ContextualError message={error} onRetry={onRetry} />
              </TableCell>
            </TableRow>
          ) : loading ? (
            Array.from({ length: 5 }, (_, index) => (
              <TableRow
                // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder rows.
                key={index}
                className="hover:bg-transparent @max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:[&>td:last-child]:hidden"
              >
                {Array.from({ length: 5 }, (_, cellIndex) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder cells.
                  <TableCell key={cellIndex}>
                    <Skeleton className="h-4 w-full max-w-40" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rooms.length === 0 ? (
            <TableRow className="hover:bg-transparent @max-2xl:block">
              <TableCell colSpan={5} className="p-0 @max-2xl:block">
                <div className="sticky left-0 w-full max-w-[calc(100vw-2rem)]">
                  <EmptyState title={emptyTitle} action={emptyAction} />
                </div>
              </TableCell>
            </TableRow>
          ) : (
            rooms.map((room) => {
              const deleteAction = {
                id: "delete",
                label: t("deleteRoom"),
                icon: <TrashIcon aria-hidden="true" />,
                destructive: true,
                onSelect: () => onOpenDelete(room),
              };
              return (
                <TableRow
                  key={room.id}
                  role="row"
                  className="@max-2xl:grid @max-2xl:grid-cols-[minmax(0,1fr)_auto] @max-2xl:items-center @max-2xl:gap-x-3 @max-2xl:px-4 @max-2xl:py-2"
                >
                  <TableCell
                    role="cell"
                    className="relative min-w-0 pl-4 font-medium @max-2xl:col-start-1 @max-2xl:row-start-1 @max-2xl:p-0"
                    {...roomCellProps(room.id, "name")}
                  >
                    <EditableRoomTextCell
                      fieldLabel={t("columnRoom")}
                      value={room.name}
                      onSave={async (name) => onSave(room, { name: name.trim() })}
                    />
                  </TableCell>
                  <TableCell
                    role="cell"
                    className="relative min-w-0 text-muted-foreground @max-2xl:col-start-1 @max-2xl:row-start-2 @max-2xl:p-0"
                    {...roomCellProps(room.id, "location")}
                  >
                    <EditableRoomTextCell
                      fieldLabel={t("locationLabel")}
                      value={room.location ?? ""}
                      placeholder={t("noLocationSet")}
                      onSave={async (location) =>
                        onSave(room, { location: location.trim() || null })
                      }
                    />
                  </TableCell>
                  <TableCell
                    role="cell"
                    className="@max-2xl:col-span-2 @max-2xl:row-start-3 @max-2xl:flex @max-2xl:items-center @max-2xl:gap-2 @max-2xl:p-0 @max-2xl:pt-1"
                  >
                    <span className="text-sm text-muted-foreground @2xl:hidden">
                      {t("roomEnterpriseColumn")}
                    </span>
                    <RoomEnterpriseCell
                      room={room}
                      enterprises={enterprises}
                      onAssign={onAssignEnterprise}
                    />
                  </TableCell>
                  <TableCell
                    role="cell"
                    className="@max-2xl:col-start-2 @max-2xl:row-start-2 @max-2xl:p-0 @max-2xl:text-right"
                  >
                    <StatusBadge tone={room.status === "active" ? "success" : "warning"}>
                      {room.status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
                    </StatusBadge>
                  </TableCell>
                  <TableCell
                    role="cell"
                    className="pr-3 @max-2xl:col-start-2 @max-2xl:row-start-1 @max-2xl:p-0"
                  >
                    <div className="hidden items-center justify-end gap-1 @2xl:flex">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("editRoomAria", { room: room.name })}
                        onClick={(event) => onOpenEdit(room.id, event.currentTarget)}
                      >
                        <span>{t("editRoom")}</span>
                      </Button>
                      <RowActions
                        menuOnly
                        menuLabel={t("roomActionsAria", { room: room.name })}
                        actions={[deleteAction]}
                      />
                    </div>
                    <div className="@2xl:hidden">
                      <RowActions
                        menuOnly
                        menuLabel={t("roomActionsAria", { room: room.name })}
                        actions={[
                          {
                            id: "edit",
                            label: t("editRoomAria", { room: room.name }),
                            icon: <PencilIcon aria-hidden="true" />,
                            onSelect: () => onOpenEdit(room.id),
                          },
                          deleteAction,
                        ]}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
