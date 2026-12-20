"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The phase as the page's one view switcher: an underline row under the title
 * with a hairline across the canvas (docs/ui-standard.md §1, T5). Local until a
 * shared `UnderlineNav` exists.
 */
export function PhaseNav({
  label,
  items,
  trailing,
}: {
  label: string;
  items: ReadonlyArray<{ href: string; label: string; current: boolean }>;
  /** A quiet control at the row's end, such as the data scope. */
  trailing?: React.ReactNode;
}) {
  if (items.length === 0 && !trailing) return null;
  return (
    <div className="flex items-center justify-between gap-4 border-b">
      <nav aria-label={label} className="min-w-0">
        <ul className="-mb-px flex h-10 gap-6 overflow-x-auto scrollbar-none">
          {items.map((item) => (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={item.current ? "page" : undefined}
                className={cn(
                  "flex items-center border-b-2 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring",
                  item.current
                    ? "border-foreground text-foreground"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {trailing && <div className="-my-1 shrink-0">{trailing}</div>}
    </div>
  );
}
