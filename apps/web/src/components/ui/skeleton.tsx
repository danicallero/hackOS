import { cn } from "@/lib/utils"

/** Decorative: the holding region announces loading (`SkeletonRegion`). */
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
