import { ToolbarSortProvider } from "@/components/common/toolbar-sort-slot";
import { cn } from "@/lib/utils";

export function PageLayout({
  width = "content",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  width?: "content" | "reading" | "workspace";
}) {
  return (
    <ToolbarSortProvider>
      <div
        data-page-layout={width}
        data-wide={width === "workspace" ? "" : undefined}
        className={cn(
          "w-full min-w-0 space-y-(--space-within-section)",
          width !== "workspace" && "max-w-(--page-width-content)",
          // docs/design/ui-standard.md §1: reading text keeps the canvas's left edge; trailing padding
          // narrows the column.
          width === "reading" &&
            "pe-[max(0px,min(100%,var(--page-width-content))_-_var(--page-width-reading))]",
          className,
        )}
        {...props}
      />
    </ToolbarSortProvider>
  );
}
