"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { DotsThreeVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsThreeVertical";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { DragHandle } from "@/components/common/drag-handle";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Surface } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TOGGLE = "[data-builder-toggle]";

/**
 * H11, H44: opening one question closes another, so the page would jump and the button that had the
 * focus is gone. Keeps the row under the pointer and moves the focus to its new button.
 */
export function toggleInPlace(row: RefObject<HTMLElement | null>, change: () => void) {
  const before = row.current?.querySelector(TOGGLE)?.getBoundingClientRect().top;
  flushSync(change);
  const toggle = row.current?.querySelector<HTMLElement>(TOGGLE);
  if (!toggle || before === undefined) return;
  window.scrollBy({ top: toggle.getBoundingClientRect().top - before });
  if (document.activeElement === document.body) toggle.focus({ preventScroll: true });
}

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

const ROW = "flex min-h-14 items-center gap-1 rounded-surface px-3";

export function BuilderRow({
  icon,
  title,
  meta,
  dragHandle,
  menu,
  disabled,
  onOpen,
}: {
  icon: React.ReactNode;
  title: string;
  meta: string;
  dragHandle: React.ReactNode;
  menu?: React.ReactNode;
  disabled?: boolean;
  onOpen?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className={cn(ROW, "hover:bg-muted/40")}>
      {dragHandle}
      <PlainButton
        data-builder-toggle=""
        aria-label={`${t("edit")}: ${title}`}
        disabled={disabled}
        onClick={onOpen}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-control py-2 text-left"
      >
        <span className="shrink-0">{icon}</span>
        <span className="min-w-0">
          <span className="type-label block wrap-anywhere">{title}</span>
          <span className="text-muted-foreground block text-xs">{meta}</span>
        </span>
      </PlainButton>
      {menu}
    </div>
  );
}

/** The header of an open question, in the same place and with the same height as its row. */
export function BuilderEditorHeader({
  icon,
  title,
  dragHandle,
  menu,
  onClose,
}: {
  icon: React.ReactNode;
  title: string;
  dragHandle: React.ReactNode;
  menu: React.ReactNode;
  onClose: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className={cn(ROW, "bg-background sticky top-0 z-raised")}>
      {/* An open question is too tall to drag; its handle keeps the header aligned with the row. */}
      <span className="invisible">{dragHandle}</span>
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <span className="shrink-0">{icon}</span>
        <span className="type-label truncate">{title}</span>
      </span>
      {menu}
      <IconButton
        data-builder-toggle=""
        variant="ghost"
        label={t("collapseQuestion")}
        onClick={onClose}
      >
        <CaretUpIcon className="size-4" aria-hidden="true" />
      </IconButton>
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
  onRemove: () => void;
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
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onRemove}>
          <TrashIcon aria-hidden="true" />
          {removeLabel ?? t("remove")}
        </DropdownMenuItem>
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
