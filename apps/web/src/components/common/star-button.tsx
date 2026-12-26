"use client";

import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import type { ComponentProps } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

export function StarButton({
  starred,
  onToggle,
  iconClassName,
  variant = "ghost",
  className,
  ...props
}: Omit<ComponentProps<typeof IconButton>, "children" | "asChild" | "onClick"> & {
  starred: boolean;
  onToggle: () => void;
  iconClassName?: string;
}) {
  return (
    <IconButton
      {...props}
      variant={variant}
      aria-pressed={starred}
      onClick={onToggle}
      className={className}
      // The filled star already says it.
      data-selected-look="none"
    >
      <StarIcon
        aria-hidden="true"
        weight={starred ? "fill" : "regular"}
        className={cn(iconClassName, starred && "text-warning")}
      />
    </IconButton>
  );
}
