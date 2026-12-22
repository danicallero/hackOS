"use client";

import type { DragStartEvent, Modifier } from "@dnd-kit/core";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { DotsThreeVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsThreeVertical";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { flushSync } from "react-dom";
import { DragHandle } from "@/components/common/drag-handle";
import { PlainButton } from "@/components/common/plain-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Surface } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TOGGLE = "[data-builder-toggle]";

/**
 * H11, H44: opening one question closes another, so the page would jump and the button that had the
 * focus is gone. Keeps the row under the pointer and moves the focus to its new button.
 */
export function toggleInPlace(item: Element | null, change: () => void) {
  const top = () => item?.querySelector(TOGGLE)?.getBoundingClientRect().top;
  const before = top();
  flushSync(change);
  const after = top();
  if (before === undefined || after === undefined) return;
  window.scrollBy({ top: after - before });
  if (document.activeElement === document.body)
    item?.querySelector<HTMLElement>(TOGGLE)?.focus({ preventScroll: true });
}

/** An open question closes as it is picked up, before dnd-kit measures it. */
export function closeForDrag({ activatorEvent }: DragStartEvent, close: () => void) {
  const { target } = activatorEvent;
  toggleInPlace(target instanceof Element ? target.closest("[data-builder-item]") : null, close);
}

/**
 * Closing a question can leave too little page to keep its row where the pointer is, so the row goes
 * to the pointer. Sections travel from their own header and keep their place.
 */
export const rowUnderPointer: Modifier = ({
  active,
  activatorEvent,
  draggingNodeRect,
  transform,
}) => {
  if (
    !draggingNodeRect ||
    active?.data.current?.type === "section" ||
    !(activatorEvent instanceof MouseEvent)
  )
    return transform;
  const middle = draggingNodeRect.top + draggingNodeRect.height / 2;
  return { ...transform, y: transform.y + activatorEvent.clientY - middle };
};

/** One question list: the frame shows which questions belong together. */
export function BuilderList({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <Surface
      padding="none"
      className={cn("divide-border/60 @container divide-y", className)}
      {...props}
    />
  );
}

/**
 * The row of a question, open or closed. One component for both, so the handle being dragged stays
 * mounted when the question closes.
 */
export function BuilderRow({
  icon,
  title,
  meta,
  dragHandle,
  menu,
  disabled,
  open = false,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  meta: string;
  dragHandle: React.ReactNode;
  menu?: React.ReactNode;
  disabled?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div
      className={cn(
        "flex min-h-14 items-center gap-1 rounded-surface px-3",
        open ? "bg-background sticky top-0 z-raised" : "hover:bg-muted/40",
      )}
    >
      {dragHandle}
      {open ? (
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className="shrink-0">{icon}</span>
          <span className="type-label truncate">{title}</span>
        </span>
      ) : (
        <PlainButton
          data-builder-toggle=""
          aria-label={`${t("edit")}: ${title}`}
          disabled={disabled}
          onClick={onToggle}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-control py-2 text-left"
        >
          <span className="shrink-0">{icon}</span>
          <span className="min-w-0">
            <span className="type-label block wrap-anywhere">{title}</span>
            <span className="text-muted-foreground block text-xs">{meta}</span>
          </span>
        </PlainButton>
      )}
      {menu}
      {open && (
        <IconButton
          data-builder-toggle=""
          variant="ghost"
          label={t("collapseQuestion")}
          onClick={onToggle}
        >
          <CaretUpIcon className="size-4" aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}

export function BuilderRowMenu({
  name,
  index,
  count,
  disabled,
  onMove,
  onDuplicate,
  onRemove,
  removeLabel,
  children,
}: {
  name: string;
  index: number;
  count: number;
  disabled?: boolean;
  onMove: (dir: -1 | 1) => void;
  onDuplicate?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          variant="ghost"
          label={`${t("moreOptions")}: ${name}`}
          disabled={disabled}
          className="text-muted-foreground"
        >
          <DotsThreeVerticalIcon className="size-4" aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {children && (
          <>
            {children}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem disabled={index === 0} onSelect={() => onMove(-1)}>
          <ArrowUpIcon aria-hidden="true" />
          {t("moveUp")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === count - 1} onSelect={() => onMove(1)}>
          <ArrowDownIcon aria-hidden="true" />
          {t("moveDown")}
        </DropdownMenuItem>
        {onDuplicate && (
          <DropdownMenuItem onSelect={onDuplicate}>
            <CopyIcon aria-hidden="true" />
            {t("duplicateQuestion")}
          </DropdownMenuItem>
        )}
        {onRemove && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <TrashIcon aria-hidden="true" />
              {removeLabel ?? t("remove")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The dragged copy: the row itself, at its own size. */
export function BuilderRowPreview(props: { icon: React.ReactNode; title: string; meta: string }) {
  return (
    <div
      inert
      aria-hidden="true"
      className="bg-card rounded-surface shadow-overlay outline-2 outline-primary h-full"
    >
      <BuilderRow {...props} dragHandle={<DragHandle label="" />} />
    </div>
  );
}
