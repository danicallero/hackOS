import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { cn } from "@/lib/utils";

/** docs/design-web.md § Lists that open: the same row in every select, picker and menu. */
export const optionRow =
  "relative flex min-h-control cursor-default items-center gap-2 rounded-control px-2 py-1.5 text-sm outline-hidden select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export const optionRowFocus =
  "focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50";

/** Several answers: a box before the label. A single answer is a check after it. */
export function OptionBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-slot="option-box"
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-control border",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
      )}
    >
      {checked && <CheckIcon className="size-3 text-primary-foreground" />}
    </span>
  );
}
