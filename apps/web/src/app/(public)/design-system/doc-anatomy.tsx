"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface AnatomyPart {
  name: MessageKey;
  text: MessageKey;
  /** Selector of the element inside the figure that the number points at. */
  target: string;
  below?: boolean;
  /** Points at its leading edge, from higher up so its number clears the next one. */
  edge?: boolean;
  /** Stands at its leading side, for parts stacked one under another. */
  beside?: boolean;
}

function Mark({ number }: { number: number }) {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-xs text-background tabular-nums">
      {number}
    </span>
  );
}

/** A still picture of the component with its parts numbered, and what each one is for. */
export function Anatomy({
  parts,
  children,
}: {
  parts: readonly AnatomyPart[];
  children: ReactNode;
}) {
  const { t } = useLocale();
  const figure = useRef<HTMLDivElement>(null);
  const [points, setPoints] = useState<readonly { left: number; top: number }[]>([]);

  useLayoutEffect(() => {
    const box = figure.current;
    if (!box) return;
    const measure = () => {
      const origin = box.getBoundingClientRect();
      setPoints(
        parts.map(({ target, below, edge, beside }) => {
          const at = box.querySelector(target)?.getBoundingClientRect() ?? origin;
          return {
            left: at.left - origin.left + (edge || beside ? 0 : at.width / 2),
            top: (below ? at.bottom : at.top) - origin.top + (beside ? at.height / 2 : 0),
          };
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, [parts]);

  return (
    <div className="grid items-center gap-x-8 gap-y-4 rounded-surface border bg-background p-(--inset-overlay) md:grid-cols-2">
      <div ref={figure} inert aria-hidden="true" className="relative flex justify-center py-12">
        {children}
        {parts.map((part, index) => (
          <span
            key={part.name}
            style={points[index]}
            className={cn(
              "absolute flex items-center",
              part.beside
                ? "-translate-x-full -translate-y-1/2"
                : part.below
                  ? "-translate-x-1/2 flex-col-reverse"
                  : "-translate-x-1/2 -translate-y-full flex-col",
            )}
          >
            <Mark number={index + 1} />
            <span
              className={cn(
                "bg-foreground",
                part.beside ? "h-px w-3" : part.edge ? "h-7 w-px" : "h-3 w-px",
              )}
            />
          </span>
        ))}
      </div>
      <ol className="space-y-3">
        {parts.map((part, index) => (
          <li key={part.name} className="flex gap-3">
            <Mark number={index + 1} />
            <p className="min-w-0 text-pretty">
              <span className="font-medium">{t(part.name)}</span>
              <span className="block text-sm text-muted-foreground">{t(part.text)}</span>
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
