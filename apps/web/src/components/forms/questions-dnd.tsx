"use client";

// H11. The drag handle is shared with the judging panel builder (issue #423).

import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { useLocale } from "@/lib/i18n";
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
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative motion-reduce:transition-none!",
        isDragging && "rounded-surface outline-2 outline-dashed outline-primary bg-primary/5",
      )}
    >
      <div className={cn(isDragging && "opacity-0")}>
        {children({ attributes, listeners, setActivatorNodeRef })}
      </div>
    </div>
  );
}

/** A plain SortableContext provides no drop surface when empty. */
export function DroppableBlock({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={cn(className, isOver && "ring-primary/40 rounded-surface ring-2 ring-offset-2")}
    >
      {children}
    </div>
  );
}

export function EmptyBlockHint() {
  const { t } = useLocale();
  return (
    <p className="text-muted-foreground rounded-surface border border-dashed p-4 text-center text-sm">
      {t("dropQuestionsHereDesc")}
    </p>
  );
}
