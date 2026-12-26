/** H72, H55: the halo of a field. Actions and rows use `focus-outline` and `focus-inset`. */
export const focusRing =
  "outline-none forced-colors:focus-visible:outline-solid forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

/** A card that is the chosen answer. Where you are is a fill instead: `bg-accent`. */
export const chosenCard = "border-primary bg-primary/5 ring-1 ring-primary"

const invalidRing =
  "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40"

export const fieldControl = `rounded-control border border-input bg-background shadow-floating transition-[border-color,color,box-shadow] hover:border-ring data-[state=open]:not-aria-invalid:border-ring disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${invalidRing}`

export const selectChevron = "size-4 shrink-0 text-muted-foreground opacity-50"

/** H72, H55: what every field that opens a list shares; the caller sets its width and height. */
export const listField = `flex min-w-0 max-w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left text-sm ${fieldControl}`

export const pickerTrigger = `h-control w-full ${listField}`

/** A field of several inputs and buttons that reads as one box: the box takes the halo for them. */
export const fieldShell =
  "flex h-control w-full min-w-0 items-center rounded-control border border-input bg-background shadow-floating transition-[border-color,color,box-shadow] hover:border-ring has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50 forced-colors:has-[input:focus-visible]:outline-2 forced-colors:has-[input:focus-visible]:outline-offset-2 forced-colors:has-[input:focus-visible]:outline-[Highlight] data-disabled:cursor-not-allowed data-disabled:opacity-50 data-invalid:border-destructive data-invalid:ring-destructive/20 dark:data-invalid:ring-destructive/40"
