"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import type { ComponentProps, ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const REVEAL =
  "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100";

/** The only "⋯" menu (docs/design/ui-standard.md §3). Other props reach the trigger. */
export function MoreMenu({
  label,
  showLabel = false,
  revealOnRowHover = false,
  menuClassName,
  onCloseAutoFocus,
  variant = "outline",
  size = showLabel ? "default" : "icon",
  loading,
  className,
  children,
  ...trigger
}: Omit<ComponentProps<typeof IconButton>, "label" | "asChild"> & {
  label?: string;
  showLabel?: boolean;
  /** docs/design/ui-standard.md §3: "⋯" stays visible on touch, where there is no hover. */
  revealOnRowHover?: boolean;
  menuClassName?: string;
  onCloseAutoFocus?: (event: Event) => void;
  /** The menu items. */
  children: ReactNode;
}) {
  const { t } = useLocale();
  const name = label ?? t("moreActions");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          {...trigger}
          variant={variant}
          size={size}
          label={name}
          loading={loading}
          className={cn(revealOnRowHover && !loading && REVEAL, className)}
        >
          {loading ? null : <DotsThreeIcon aria-hidden="true" weight="bold" />}
          {showLabel && name}
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className={menuClassName}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
