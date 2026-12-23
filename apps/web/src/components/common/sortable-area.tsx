"use client";

import {
  closestCenter,
  DndContext,
  type DndContextProps,
  KeyboardSensor,
  type Over,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useId, useRef } from "react";
import { useLocale } from "@/lib/i18n";

/**
 * Holds every list whose rows are dragged by a `DragHandle` (H11, H72). dnd-kit speaks English and
 * numbers its contexts per process, so the announcements and the id are set here.
 */
export function SortableArea({
  collisionDetection = closestCenter,
  children,
  ...props
}: Omit<DndContextProps, "id" | "sensors" | "accessibility">) {
  const { t } = useLocale();
  const id = useId();
  const moved = useRef(false);
  const sensors = useSensors(
    // Clicks on the controls of a row must not start a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const place = (over: Over | null) => {
    const { sortable, label } = over?.data.current ?? {};
    if (sortable)
      return t("sortablePosition", {
        position: sortable.index + 1,
        total: sortable.items.length,
      });
    return typeof label === "string" ? label : null;
  };
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{
        screenReaderInstructions: { draggable: t("sortableInstructions") },
        announcements: {
          onDragStart: () => {
            moved.current = false;
            return t("sortableLifted");
          },
          onDragOver: ({ active, over }) => {
            // The first event is the row over itself, and would silence the pickup.
            if (!moved.current && over?.id === active.id) return;
            moved.current = true;
            return place(over) ?? t("sortableElsewhere");
          },
          onDragEnd: ({ over }) => {
            const at = place(over);
            return at ? t("sortableDroppedAt", { place: at }) : t("sortableDropped");
          },
          onDragCancel: () => t("sortableCancelled"),
        },
      }}
      {...props}
    >
      {children}
    </DndContext>
  );
}
