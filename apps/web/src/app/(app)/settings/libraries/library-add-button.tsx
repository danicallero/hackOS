"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { Button } from "@/components/ui/button";

export function LibraryAddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" className="-ml-3 shrink-0" onClick={onClick}>
      <PlusIcon aria-hidden="true" />
      {label}
    </Button>
  );
}
