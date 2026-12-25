import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** `transform-gpu` makes the box the containing block of what is fixed to the window. */
export function WindowFrame({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("relative w-full transform-gpu [--cookie-notice-inset:0px]", className)}>
      {children}
    </div>
  );
}
