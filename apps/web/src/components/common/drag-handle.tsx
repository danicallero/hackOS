"use client";

// H11

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { useSyncExternalStore } from "react";
import { IconButton } from "@/components/common/icon-button";
import { cn } from "@/lib/utils";

/** dnd-kit's KeyboardSensor: Space/Enter picks up, arrows move, Escape cancels. */
export function DragHandle({
  attributes,
  listeners,
  label,
  disabled,
}: {
  attributes: ReturnType<typeof useSortable>["attributes"];
  listeners: ReturnType<typeof useSortable>["listeners"];
  label: string;
  disabled?: boolean;
}) {
  return (
    <IconButton
      variant="ghost"
      label={label}
      className="button-static text-muted-foreground hover:bg-muted hover:text-foreground -ml-1.5 cursor-grab touch-none active:cursor-grabbing"
      {...attributes}
      {...listeners}
      disabled={disabled}
    >
      <DotsSixVerticalIcon className="size-4" aria-hidden="true" />
    </IconButton>
  );
}

/** #849: with an overlay, the active item keeps its dimensions and marks the destination. */
export function SortableItem({
  id,
  data,
  hideWhileDragging = false,
  children,
}: {
  id: string;
  data?: Record<string, unknown>;
  hideWhileDragging?: boolean;
  children: (drag: {
    attributes: ReturnType<typeof useSortable>["attributes"];
    listeners: ReturnType<typeof useSortable>["listeners"];
  }) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data,
  });
  return (
    <div
      ref={setNodeRef}
      data-drop-placeholder={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative motion-reduce:transition-none!",
        isDragging &&
          hideWhileDragging &&
          "rounded-surface outline-2 outline-dashed outline-primary bg-primary/5",
        isDragging && !hideWhileDragging && "z-raised opacity-60",
      )}
    >
      <div className={cn(isDragging && hideWhileDragging && "opacity-0")}>
        {children({ attributes, listeners })}
      </div>
    </div>
  );
}

/** Without dnd-kit's default scale, which reads as a jump on short rows. */
export const dragOverlayDropAnimation = {
  duration: 200,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
};

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useReducedDragMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false,
  );
}
