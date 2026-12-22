"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** docs/ui-standard.md §3: opens a small form inside its section. `controls` is the region's id. */
export function DisclosureButton({
  open,
  controls,
  onOpenChange,
  children,
}: {
  open: boolean;
  controls: string;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="link"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={() => onOpenChange(!open)}
    >
      {children}
      <CaretDownIcon
        aria-hidden="true"
        className={cn("size-4 transition-transform", open && "rotate-180")}
      />
    </Button>
  );
}
