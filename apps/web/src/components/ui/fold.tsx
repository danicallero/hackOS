"use client";

import { type ReactNode, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** What is already open when the page arrives does not unfold. */
export function useUnfolding() {
  const [arrived, setArrived] = useState(false);
  useEffect(() => setArrived(true), []);
  return arrived;
}

/** docs/design/ui-standard.md §5. Radix stops transitions on its own element to measure it, so this moves inside. */
export function Fold({
  unfolding,
  className,
  children,
}: {
  unfolding: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-fold="" data-unfolding={unfolding || undefined}>
      <div data-fold-body="" className={cn(className)}>
        {children}
      </div>
    </div>
  );
}
