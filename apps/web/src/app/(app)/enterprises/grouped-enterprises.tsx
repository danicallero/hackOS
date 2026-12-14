"use client";

import { closestCenter, DndContext, type DragEndEvent, useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createContext, useContext, useMemo } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { TableRow } from "@/components/ui/table";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  ENTERPRISE_GRID,
  ENTERPRISE_TABLE_CLASS,
  EnterpriseMobileRow,
  EnterpriseRowActions,
} from "./enterprise-columns";
import { type Enterprise, GROUP_PREFIX, groupEnterprises, moveEnterprise } from "./shared";

type DragBindings = Pick<ReturnType<typeof useSortable>, "attributes" | "listeners">;
const DragBindingsContext = createContext<DragBindings | null>(null);

function SortableEnterpriseRow({
  id,
  props,
  children,
}: {
  id: string;
  props: { className?: string; onClick?: () => void };
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const bindings = useMemo(() => ({ attributes, listeners }), [attributes, listeners]);
  return (
    <DragBindingsContext.Provider value={bindings}>
      <TableRow
        ref={setNodeRef}
        style={{ transform: CSS.Transform.toString(transform), transition }}
        className={cn(props.className, isDragging && "relative z-10 bg-muted opacity-70")}
        onClick={props.onClick}
      >
        {children}
      </TableRow>
    </DragBindingsContext.Provider>
  );
}

function RowHandle({ name }: { name: string }) {
  const { t } = useLocale();
  const bindings = useContext(DragBindingsContext);
  if (!bindings) return null;
  return (
    <DragHandle
      attributes={bindings.attributes}
      listeners={bindings.listeners}
      label={t("dragToReorderAria", { name })}
    />
  );
}

function DropSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section
      ref={setNodeRef}
      className={cn("space-y-2 rounded-lg", isOver && "outline-2 outline-dashed outline-primary")}
    >
      <h2 className="type-subheading">{title}</h2>
      {children}
    </section>
  );
}

/** H45: one table per priority, same columns as the list; drag a row to reorder it or into another priority. */
export function GroupedEnterprises({
  enterprises,
  visible,
  columns,
  busy,
  onMove,
  onVisibility,
}: {
  enterprises: Enterprise[];
  /** The ones the search and filters leave on screen. */
  visible: Enterprise[];
  columns: Column<Enterprise>[];
  busy: boolean;
  onMove: (ids: number[], priority: number) => void;
  onVisibility: (enterprise: Enterprise, visible: boolean) => void;
}) {
  const { t } = useLocale();
  const groups = useMemo(() => groupEnterprises(visible), [visible]);
  const sensors = useSortableSensors();
  const tableColumns = useMemo(
    // Rows keep their manual order, so these tables do not sort.
    () =>
      columns
        .filter((column) => column.id !== "priority")
        .map((column) => ({ ...column, sortValue: undefined })),
    [columns],
  );
  const nextPriority = Math.max(0, ...enterprises.map((e) => e.priority ?? 0)) + 1;

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || busy || active.id === over.id) return;
    const move = moveEnterprise(enterprises, Number(active.id), String(over.id));
    if (move) onMove(move.ids, move.priority);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <div className="space-y-8">
        {groups.map((group) => (
          <DropSection
            key={group.priority ?? "none"}
            id={`${GROUP_PREFIX}${group.priority ?? "none"}`}
            title={
              group.priority != null
                ? t("priorityGroupLabel", { priority: group.priority })
                : t("noPriority")
            }
          >
            <SortableContext
              items={group.items.map((e) => String(e.id))}
              strategy={verticalListSortingStrategy}
            >
              <DataTable
                grid={ENTERPRISE_GRID}
                tableClassName={ENTERPRISE_TABLE_CLASS}
                columns={tableColumns}
                data={group.items}
                getRowId={(e) => String(e.id)}
                rowControl={{
                  width: "w-36",
                  cell: (e) => (
                    <div className="flex items-center justify-end gap-1">
                      <EnterpriseRowActions enterprise={e} onVisibility={onVisibility} />
                      <RowHandle name={e.name} />
                    </div>
                  ),
                }}
                renderMobileRow={(e) => (
                  <SortableItem id={String(e.id)}>
                    {(drag) => (
                      <EnterpriseMobileRow
                        enterprise={e}
                        showPriority={false}
                        onVisibility={onVisibility}
                        dragHandle={
                          <DragHandle {...drag} label={t("dragToReorderAria", { name: e.name })} />
                        }
                      />
                    )}
                  </SortableItem>
                )}
                renderRow={(e, props, cells) => (
                  <SortableEnterpriseRow key={e.id} id={String(e.id)} props={props}>
                    {cells}
                  </SortableEnterpriseRow>
                )}
              />
            </SortableContext>
          </DropSection>
        ))}
        <DropSection
          id={`${GROUP_PREFIX}${nextPriority}`}
          title={t("newPriorityGroup", { priority: nextPriority })}
        >
          <div className="h-12 rounded-lg border border-dashed" />
        </DropSection>
      </div>
    </DndContext>
  );
}
