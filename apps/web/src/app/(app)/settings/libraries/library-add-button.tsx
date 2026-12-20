"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { Button } from "@/components/ui/button";

/** docs/ui-standard.md §1 T4: an editable list grows from its end. */
export function LibraryAddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" className="-ml-3 shrink-0" onClick={onClick}>
      <PlusIcon aria-hidden="true" />
      {label}
    </Button>
  );
}
