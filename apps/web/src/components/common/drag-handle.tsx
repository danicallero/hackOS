"use client";

// H11

import { DragOverlay } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import { motionMs, motionToken } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** dnd-kit's KeyboardSensor: Space/Enter picks up, arrows move, Escape cancels. */
export function DragHandle({
  attributes,
  listeners,
  label,
  disabled,
}: {
  attributes?: ReturnType<typeof useSortable>["attributes"];
  listeners?: ReturnType<typeof useSortable>["listeners"];
  label: string;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  return (
    <IconButton
      variant="ghost"
      flush="start"
      label={label}
      className="button-static text-muted-foreground hover:bg-muted hover:text-foreground cursor-grab touch-none active:cursor-grabbing"
      {...attributes}
      {...listeners}
      aria-roledescription={attributes && t("sortableRole")}
      disabled={disabled}
    >
      <DotsSixVerticalIcon aria-hidden="true" />
    </IconButton>
  );
}

type Sortable = ReturnType<typeof useSortable>;

/** dnd-kit asks for no time at all while it puts a dropped row back in the page. */
export const sortTransition = (transition: Sortable["transition"]) =>
  transition && !transition.includes(" 0ms") ? "var(--sort-transition)" : transition;

/**
 * Rows of a vertical list only travel up and down: following the pointer sideways scrolls narrow
 * screens. Translate, not Transform, because dnd-kit scales rows of different heights into each
 * other.
 */
export function sortableRowStyle({
  transform,
  transition,
}: Pick<Sortable, "transform" | "transition">): React.CSSProperties {
  return {
    transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
    transition: sortTransition(transition),
  };
}

/** What the pointer carries, over whatever is under it. */
export const LIFTED = "shadow-overlay outline-2 outline-primary";

/** The row in hand of a list without an overlay. Opaque, so the rows below do not show through. */
export const LIFTED_ROW = `relative z-raised rounded-control bg-card ${LIFTED}`;

/** #849: with an overlay, the active item keeps its dimensions and marks the destination. */
export function SortableItem({
  id,
  data,
  disabled,
  hideWhileDragging = false,
  children,
}: {
  id: string;
  data?: Record<string, unknown>;
  disabled?: boolean;
  hideWhileDragging?: boolean;
  children: (drag: Pick<Sortable, "attributes" | "listeners">) => React.ReactNode;
}) {
  const sortable = useSortable({ id, data, disabled });
  const { attributes, listeners, setNodeRef, isDragging, isOver, active } = sortable;
  // Items of another list do not make room here, so the destination needs its own mark.
  const insertsHere =
    isOver && active?.data.current?.sortable?.containerId !== sortable.data.sortable.containerId;
  return (
    <div
      ref={setNodeRef}
      data-drop-placeholder={isDragging || undefined}
      style={sortableRowStyle(sortable)}
      className={cn(
        "relative motion-reduce:transition-none!",
        isDragging &&
          (hideWhileDragging
            ? "rounded-surface outline-2 outline-dashed outline-primary -outline-offset-2 bg-primary/5"
            : LIFTED_ROW),
        insertsHere &&
          "before:absolute before:inset-x-0 before:-top-px before:h-0.5 before:rounded-full before:bg-primary",
      )}
    >
      <div className={cn(isDragging && hideWhileDragging && "opacity-0")}>
        {children({ attributes, listeners })}
      </div>
    </div>
  );
}

/** Without dnd-kit's default scale, which reads as a jump on short rows. */
const dropAnimation = () => ({
  duration: motionMs("--motion-base"),
  easing: motionToken("--ease-move"),
});

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useReducedDragMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false,
  );
}

/**
 * The floating copy of the dragged item. It hangs from the body because a transformed ancestor (a
 * tab panel while it enters) becomes the containing block of a fixed element: the copy would be
 * offset and pick the wrong destination.
 */
export function SortableOverlay({
  zIndex,
  children,
}: {
  zIndex?: number;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedDragMotion();
  if (typeof document === "undefined") return null;
  return createPortal(
    <DragOverlay zIndex={zIndex} dropAnimation={reducedMotion ? null : dropAnimation()}>
      {children}
    </DragOverlay>,
    document.body,
  );
}
