"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

/** The usual action in one press, its variations behind the arrow. */
export function SplitButton({
  menu,
  menuLabel,
  menuClassName,
  variant = "outline",
  loading,
  disabled,
  className,
  ...action
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "asChild"> & {
  variant?: "default" | "outline";
  /** The menu items. Without any, it is a plain `Button`. */
  menu?: ReactNode;
  menuLabel: string;
  menuClassName?: string;
}) {
  const main = (
    <Button
      type="button"
      {...action}
      variant={variant}
      loading={loading}
      disabled={disabled}
      className={cn(menu && "rounded-e-none focus-visible:z-1", className)}
    />
  );
  if (!menu) return main;
  return (
    <div
      data-slot="split-button"
      className={cn("inline-flex", variant === "default" ? "gap-px" : "-space-x-px")}
    >
      {main}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label={menuLabel}
            variant={variant}
            disabled={disabled || loading}
            className="rounded-s-none focus-visible:z-1"
          >
            <CaretDownIcon aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={menuClassName}>
          {menu}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
