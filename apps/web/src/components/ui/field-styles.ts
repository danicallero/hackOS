/**
 * Shared focus and field classes (H72, H55). Bordered controls take
 * `focusRing`; controls whose look the caller owns take `focusOutline`, which
 * never clips inside overflow containers.
 */
export const focusRing =
  "outline-none forced-colors:focus-visible:outline-solid forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

export const focusOutline =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

export const invalidRing =
  "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40"

export const fieldControl = `rounded-control border border-input bg-background shadow-floating transition-[border-color,color,box-shadow] hover:border-ring disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${invalidRing}`

/** The one chevron every select-like trigger ends in: Select, MultiSelect and the pickers. */
export const selectChevron = "size-4 shrink-0 text-muted-foreground opacity-50"

/** A picker's outline Button drawn as the Select trigger it stands beside: same border, inset and shadow. */
export const pickerTrigger =
  "w-full min-w-0 max-w-full justify-between rounded-control border-input px-3 font-normal shadow-floating hover:border-ring"
