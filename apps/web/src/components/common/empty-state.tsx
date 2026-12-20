import { cn } from "@/lib/utils";

/**
 * Quiet empty/zero state: a title, an optional line saying why, and at most one
 * action. Type and spacing carry the hierarchy; there is no icon or tinted
 * container (docs/DESIGN.md §6). Left-aligned with the page, one row below what
 * precedes it (docs/ui-standard.md §3); centred only on a page with nothing else.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
  inline,
  align = "start",
}: {
  title: string;
  /** Secondary line under the title, e.g. why the state is empty. */
  description?: string;
  /** The one thing to do next, e.g. a "Create" button. */
  action?: React.ReactNode;
  className?: string;
  /** Empty section under a heading: left-aligned quiet text, no vertical padding. */
  inline?: boolean;
  /** `center` only when the whole page is empty. */
  align?: "start" | "center";
}) {
  if (inline)
    return (
      <div className={cn("min-w-0 space-y-2", className)}>
        <p className="text-muted-foreground text-sm text-pretty">{description ?? title}</p>
        {action}
      </div>
    );
  const centered = align === "center";
  return (
    <div
      data-enter=""
      data-align={align}
      className={cn(
        "flex min-w-0 flex-col gap-3",
        centered
          ? "items-center justify-center px-6 py-10 text-center"
          : "max-w-116 items-start pt-10",
        className,
      )}
    >
      <div className="w-full min-w-0 space-y-1">
        <p className="text-sm font-medium text-balance">{title}</p>
        {description && (
          <p
            className={cn(
              "text-muted-foreground w-full wrap-break-word whitespace-normal text-sm text-pretty",
              centered && "mx-auto max-w-sm",
            )}
          >
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
