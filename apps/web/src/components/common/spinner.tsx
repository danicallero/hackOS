import { SpinnerGapIcon } from "@phosphor-icons/react/dist/ssr/SpinnerGap";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Consistent Phosphor loading spinner with the shared size and spin animation. */
export function Spinner({ className, ...props }: Omit<ComponentProps<"svg">, "ref">) {
  return (
    <SpinnerGapIcon
      {...props}
      className={cn("size-4 motion-safe:animate-spin", className)}
      aria-hidden
    />
  );
}
