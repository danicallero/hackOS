import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

const surfaceVariants = cva("rounded-surface border bg-card text-foreground", {
  variants: {
    padding: {
      none: "",
      compact: "p-(--inset-compact)",
      default: "p-(--inset-surface)",
      spacious: "p-(--inset-overlay)",
    },
  },
  defaultVariants: {
    padding: "default",
  },
});

const overlayVariants = cva(
  "rounded-overlay border bg-popover text-foreground outline-none",
  {
    variants: {
      elevation: {
        floating: "shadow-floating",
        modal: "shadow-overlay",
      },
    },
    defaultVariants: {
      elevation: "floating",
    },
  },
);

/**
 * docs/design-web.md § Lists that open: the surface and motion of every list, menu and popover. No
 * zoom: on a list as wide as its field it reads as the whole form moving.
 */
const floatingLayer = cn(
  overlayVariants({ elevation: "floating" }),
  "pointer-events-auto z-overlay",
  "data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1",
  "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
  "motion-reduce:animate-none! motion-reduce:transition-none!",
);

/** The room every floating layer keeps from the window edge. */
const WINDOW_MARGIN = 8;

/**
 * docs/design-web.md § Lists that open: a list joined to its trigger as one box, with the surface,
 * border, row height and text edge of the value it edits. The frame is drawn
 * from the list, which is the side that knows whether it opened above or below; the 6px strip
 * squares the trigger's corners at the seam. The caller sets `--attached-head` to the trigger's
 * height, and the list must not clip its overflow.
 */
const attachedList = cn(
  "relative rounded-control border-input bg-background text-foreground data-[side=bottom]:slide-in-from-top-0 data-[side=top]:slide-in-from-bottom-0 data-[side=bottom]:rounded-t-none data-[side=top]:rounded-b-none",
  "before:pointer-events-none before:absolute before:-inset-x-px before:h-[calc(var(--attached-head)+1px)] before:border before:border-input",
  "data-[side=bottom]:before:bottom-full data-[side=bottom]:before:rounded-t-control data-[side=bottom]:before:border-b-0",
  "data-[side=top]:before:top-full data-[side=top]:before:rounded-b-control data-[side=top]:before:border-t-0",
  "after:pointer-events-none after:absolute after:inset-x-0 after:h-1.5 after:bg-background",
  "data-[side=bottom]:after:bottom-[calc(100%+1px)] data-[side=top]:after:top-[calc(100%+1px)]",
  "data-[side=bottom]:border-t-border data-[side=top]:border-b-border",
  "**:data-[slot=command]:bg-transparent **:data-[slot=command-group]:px-0 **:data-radix-select-viewport:px-0 **:data-radix-select-viewport:min-w-0",
  "**:data-[slot=command-input-wrapper]:h-8 **:data-[slot=command-input-wrapper]:px-[5px] pointer-coarse:**:data-[slot=command-input-wrapper]:h-control",
  "**:data-[slot=command-item]:min-h-8 **:data-[slot=command-item]:rounded-none **:data-[slot=command-item]:px-[5px] pointer-coarse:**:data-[slot=command-item]:min-h-control",
  "**:data-[slot=select-item]:min-h-8 **:data-[slot=select-item]:rounded-none **:data-[slot=select-item]:pl-[5px] pointer-coarse:**:data-[slot=select-item]:min-h-control",
  "**:data-[slot=command-item]:data-[selected=true]:bg-muted **:data-[slot=command-item]:data-[selected=true]:text-foreground",
  "**:data-[slot=select-item]:focus:bg-muted **:data-[slot=select-item]:focus:text-foreground",
);
const attachedTrigger = "data-[state=open]:bg-background data-[state=open]:hover:bg-background";

type SurfaceProps = React.ComponentProps<"div"> &
  VariantProps<typeof surfaceVariants> & {
    /** `section` is for a labelled landmark of the page. */
    as?: "div" | "section" | "article";
  };

function Surface({ className, padding, as: Tag = "div", ...props }: SurfaceProps) {
  return (
    <Tag
      data-slot={Tag === "section" ? "section" : "surface"}
      data-enter=""
      className={cn(surfaceVariants({ padding }), className)}
      {...props}
    />
  );
}

export {
  attachedList,
  attachedTrigger,
  floatingLayer,
  overlayVariants,
  Surface,
  surfaceVariants,
  WINDOW_MARGIN,
};
