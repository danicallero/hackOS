"use client";

// H11. The drag handle is shared with the judging panel builder (issue #423).

import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { DragHandle, SortableItem, sortableRowStyle } from "@/components/common/drag-handle";
import { cn } from "@/lib/utils";

export { DragHandle };

export function SortableField({
  id,
  children,
}: {
  id: string;
  children: (drag: {
    attributes: ReturnType<typeof useSortable>["attributes"];
    listeners: ReturnType<typeof useSortable>["listeners"];
  }) => React.ReactNode;
}) {
  return (
    <SortableItem id={id} data={{ type: "field" }} hideWhileDragging>
      {children}
    </SortableItem>
  );
}

export function SortableSection({
  id,
  children,
}: {
  id: string;
  children: (drag: {
    attributes: ReturnType<typeof useSortable>["attributes"];
    listeners: ReturnType<typeof useSortable>["listeners"];
    setActivatorNodeRef: ReturnType<typeof useSortable>["setActivatorNodeRef"];
  }) => React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, data: { type: "section" } });
  return (
    <div
      ref={setNodeRef}
      data-drop-placeholder={isDragging || undefined}
      style={sortableRowStyle({ transform, transition })}
      className={cn(
        "relative motion-reduce:transition-none!",
        isDragging && "rounded-surface outline-2 outline-dashed outline-primary",
      )}
    >
      <div className={cn(isDragging && "opacity-0")}>
        {children({ attributes, listeners, setActivatorNodeRef })}
      </div>
    </div>
  );
}

/** A plain SortableContext provides no drop surface when empty or past its last item. */
export function DroppableBlock({
  id,
  empty,
  label,
  className,
  overClassName = "outline-2 outline-primary",
  children,
}: {
  id: string;
  /** Without questions of its own to land on, the block itself is the destination. */
  empty: boolean;
  /** Read aloud when a keyboard drag reaches the block. */
  label?: string;
  className?: string;
  overClassName?: string;
  children?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { type: "block", empty, label } });
  return (
    <div ref={setNodeRef} className={cn("rounded-surface", className, isOver && overClassName)}>
      {children}
    </div>
  );
}
