"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** On-demand explanation for an unfamiliar field; opens on tap, click or keyboard. */
export function InfoHint({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          aria-label={label}
        >
          <InfoIcon aria-hidden="true" className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 text-pretty text-sm">{children}</PopoverContent>
    </Popover>
  );
}
