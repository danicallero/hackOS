"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/** docs/design/ui-standard.md §3: opens a small form inside its section. `controls` is the region's id. */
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
        className={cn("size-4 transition-transform duration-(--motion-base)", open && "rotate-180")}
      />
    </Button>
  );
}

/** What a `DisclosureButton` that lives somewhere else opens. Folded, it takes no room. */
export function DisclosureRegion({
  id,
  open,
  className,
  children,
}: {
  id: string;
  open: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Collapsible open={open} className="has-[>[hidden]]:hidden">
      <CollapsibleContent id={id} className={className}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** One folded block that keeps its own open state. */
export function Disclosure({
  label,
  className,
  children,
}: {
  label: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const region = useId();
  return (
    <Collapsible open={open} onOpenChange={setOpen} className={className}>
      <DisclosureButton open={open} controls={region} onOpenChange={setOpen}>
        {label}
      </DisclosureButton>
      <CollapsibleContent id={region} className="pt-2">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
