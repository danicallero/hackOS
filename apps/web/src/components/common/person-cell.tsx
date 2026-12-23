import type { ReactNode } from "react";
import { ROW_META } from "@/components/common/data-table";
import { type EnlargePhoto, UserAvatar } from "@/components/common/user-avatar";
import { cn } from "@/lib/utils";

const AVATAR = { sm: "size-7", default: "size-8", md: "size-9", lg: "size-10" } as const;

/** A person in a table cell or list row. The row or the caller's link opens them, not the name. */
export function PersonCell({
  userId,
  name,
  image,
  meta,
  aside,
  size = "default",
  wrap = false,
  presenceLabel,
  avatarClassName,
  enlarge,
}: {
  userId: string | number;
  name: string;
  image: string | null | undefined;
  /** One line under the name: an email, a role. */
  meta?: ReactNode;
  aside?: ReactNode;
  size?: keyof typeof AVATAR;
  /** Breaks long text instead of cutting it, for rows that grow. */
  wrap?: boolean;
  presenceLabel?: string;
  avatarClassName?: string;
  /** `nested` when the row or a link around the cell opens the person. */
  enlarge?: EnlargePhoto;
}) {
  return (
    <span className={cn("flex min-w-0 items-center", size === "sm" ? "gap-2" : "gap-3")}>
      <UserAvatar
        decorative
        userId={userId}
        name={name}
        image={image}
        presenceLabel={presenceLabel}
        enlarge={enlarge}
        className={cn(AVATAR[size], avatarClassName)}
      />
      <span className="min-w-0">
        <span className={cn("block type-row-title", wrap ? "wrap-break-word" : "truncate")}>
          {name}
        </span>
        {meta &&
          (wrap ? (
            <span
              className={cn(
                "block font-normal text-muted-foreground wrap-anywhere",
                size === "lg" ? "text-sm" : "text-xs",
              )}
            >
              {meta}
            </span>
          ) : (
            <span {...ROW_META}>{meta}</span>
          ))}
      </span>
      {aside}
    </span>
  );
}
