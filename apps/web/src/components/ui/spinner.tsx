import { SpinnerGapIcon } from "@phosphor-icons/react/dist/ssr/SpinnerGap";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Spinner({
  label,
  className,
  ...props
}: Omit<ComponentProps<"svg">, "ref"> & {
  /** Announces the wait. Leave it out when the text or the button beside it already says so. */
  label?: string;
}) {
  const icon = (
    <SpinnerGapIcon
      {...props}
      className={cn("size-4 motion-safe:animate-spin", className)}
      aria-hidden
    />
  );
  if (!label) return icon;
  return (
    <span role="status" className="inline-flex">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}
