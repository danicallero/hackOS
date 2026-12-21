import { cn } from "@/lib/utils";
import { EmptyArt, type EmptyArtKind } from "./empty-art";

/**
 * Quiet empty/zero state: a title, an optional line saying why, and at most one
 * action. Type and spacing carry the hierarchy; there is no icon or tinted
 * container (docs/design-web.md § Empty, error and status). Left-aligned with the page, one row below what
 * precedes it (docs/ui-standard.md §3); centred only on a page with nothing else.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
  inline,
  art,
}: {
  title: string;
  /** Secondary line under the title, e.g. why the state is empty. */
  description?: string;
  /** The one thing to do next, e.g. a "Create" button. */
  action?: React.ReactNode;
  className?: string;
  /** Empty section under a heading: left-aligned quiet text, no vertical padding; with `art` it is centred in its section. */
  inline?: boolean;
  /**
   * A loose line doodle above the title, for an empty page or panel rather than
   * an empty section. Without it the state is left-aligned; with it, centred.
   */
  art?: EmptyArtKind;
}) {
  if (inline)
    return (
      <div
        className={cn(
          "min-w-0 space-y-2",
          art && "flex flex-col items-center gap-3 space-y-0 py-6 text-center",
          className,
        )}
      >
        {art && <EmptyArt kind={art} className="h-28 w-40" />}
        <p className="text-muted-foreground text-sm text-pretty">{description ?? title}</p>
        {action}
      </div>
    );
  // An illustrated empty state is the whole content of its page or panel: centred in the room left.
  const centered = art !== undefined;
  return (
    <div
      data-enter=""
      data-align={centered ? "center" : "start"}
      className={cn(
        "flex min-w-0 flex-col gap-3",
        centered
          ? cn(
              "items-center justify-center px-6 py-10 text-center",
              art && "min-h-[min(28rem,55vh)] max-md:min-h-[min(16rem,40vh)] max-md:py-6",
            )
          : "max-w-116 items-start pt-10",
        className,
      )}
    >
      {art && <EmptyArt kind={art} />}
      <div className="w-full min-w-0 space-y-1">
        <p className="type-label text-balance">{title}</p>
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
