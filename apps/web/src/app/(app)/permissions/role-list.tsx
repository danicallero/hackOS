"use client";

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { LockIcon } from "@phosphor-icons/react/dist/csr/Lock";
import Link from "next/link";
import { useMemo } from "react";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { StatusBadge } from "@/components/common/status-badge";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { useLocale } from "@/lib/i18n";
import type { RoleSummary } from "@/lib/types";

/**
 * H8: the role hierarchy as a short list (T1s). Each row opens the role's
 * record; drag or keyboard-move a row to reorder: the new position is the
 * midpoint between its new neighbours, and when there is no room `onReorder`
 * is not called. Protected roles (system:superadmin, CLI-only) are pinned on
 * top with a lock and never move.
 */
export function RoleList({
  roles,
  onReorder,
}: {
  roles: RoleSummary[];
  onReorder: (roleId: number, newPosition: number) => void;
}) {
  const { t } = useLocale();
  const protectedRoles = useMemo(() => roles.filter((r) => r.isProtected), [roles]);
  const sortable = useMemo(
    () => [...roles].filter((r) => !r.isProtected).sort((a, b) => b.position - a.position),
    [roles],
  );
  const sensors = useSortableSensors();

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const fromIndex = sortable.findIndex((r) => String(r.id) === String(active.id));
    const toIndex = sortable.findIndex((r) => String(r.id) === String(over.id));
    if (fromIndex === -1 || toIndex === -1) return;
    const reordered = arrayMove(sortable, fromIndex, toIndex);
    const newPosition = computeNewPosition(reordered, toIndex);
    if (newPosition === null) return;
    onReorder(reordered[toIndex].id, newPosition);
  }

  return (
    <div className="divide-border/60 divide-y border-b">
      <div className="text-muted-foreground flex h-8 items-center gap-1 text-xs font-medium">
        <span className="w-8 shrink-0" />
        <span className="w-80 min-w-0 shrink">{t("name")}</span>
        <span className="w-20 shrink-0 text-right">{t("membersTitle")}</span>
      </div>
      {protectedRoles.map((role) => (
        <RoleRow key={role.id} role={role} locked />
      ))}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={sortable.map((r) => String(r.id))}
          strategy={verticalListSortingStrategy}
        >
          {sortable.map((role) => (
            <SortableItem key={role.id} id={String(role.id)}>
              {({ attributes, listeners }) => (
                <RoleRow
                  role={role}
                  dragHandle={
                    <DragHandle
                      attributes={attributes}
                      listeners={listeners}
                      label={t("dragToReorderAria", { name: role.name })}
                    />
                  }
                />
              )}
            </SortableItem>
          ))}
        </SortableContext>
      </DndContext>
    </div>
  );
}

function RoleRow({
  role,
  dragHandle,
  locked,
}: {
  role: RoleSummary;
  dragHandle?: React.ReactNode;
  locked?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="hover:bg-muted/50 group flex min-h-10 items-center gap-1">
      <span className="flex w-8 shrink-0 justify-center">{dragHandle}</span>
      <Link
        href={`/permissions/${role.id}`}
        className="row-link flex min-h-10 min-w-0 flex-1 items-center gap-1 pr-2 outline-none"
      >
        <span className="flex w-80 min-w-0 shrink items-center gap-2">
          <span className="text-sm font-medium wrap-anywhere">{role.name}</span>
          {locked && (
            <StatusBadge
              icon={<LockIcon aria-hidden="true" />}
              className="text-muted-foreground shrink-0 font-normal"
            >
              {t("systemRoleBadge")}
            </StatusBadge>
          )}
        </span>
        <span className="text-muted-foreground w-20 shrink-0 text-right text-sm tabular-nums">
          {role.memberIds.length}
        </span>
      </Link>
    </div>
  );
}

/**
 * Midpoint between the new neighbors of `reordered[toIndex]`. Returns null
 * when there's no integer room left (adjacent positions), so the caller can
 * refuse the move instead of colliding with an existing role.
 */
function computeNewPosition(reordered: RoleSummary[], toIndex: number): number | null {
  const above = reordered[toIndex - 1];
  const below = reordered[toIndex + 1];
  if (!above && !below) return null;
  if (!above) return below.position + 100;
  if (!below) return above.position - 100;
  const mid = Math.floor((above.position + below.position) / 2);
  if (mid === above.position || mid === below.position) return null;
  return mid;
}
