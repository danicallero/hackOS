import { cn } from "@/lib/utils";

/** Page canvas; the shell owns viewport padding, the page owns its reading width. */
export function PageLayout({
  width = "content",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  width?: "content" | "reading" | "workspace";
}) {
  return (
    <div
      data-page-layout={width}
      data-wide={width === "workspace" ? "" : undefined}
      className={cn(
        "mx-auto w-full min-w-0 space-y-(--page-section-gap)",
        width !== "workspace" && "max-w-(--page-width-content)",
        // Reading text keeps the content canvas's left edge (docs/ui-standard.md §1): the
        // canvas spans the content width and the trailing padding narrows the column.
        width === "reading" &&
          "pe-[max(0px,min(100%,var(--page-width-content))_-_var(--page-width-reading))]",
        className,
      )}
      {...props}
    />
  );
}
