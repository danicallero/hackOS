import { cn } from "@/lib/utils"

/** A decorative placeholder; the region that holds it announces the loading (`SkeletonRegion`). */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("skeleton-shimmer rounded-control bg-accent", className)}
      {...props}
    />
  )
}

export { Skeleton }
