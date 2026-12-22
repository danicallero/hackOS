import { cn } from "@/lib/utils";
import { EmptyArt, type EmptyArtKind } from "./empty-art";

/** docs/design-web.md § Empty, error and status; docs/ui-standard.md §3. */
export function EmptyState({
  title,
  description,
  action,
  className,
  inline,
  art,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  /** An empty section under a heading. A drawing is always centred; bare text keeps the edge. */
  inline?: boolean;
  /** For an empty page or panel rather than an empty section. */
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
