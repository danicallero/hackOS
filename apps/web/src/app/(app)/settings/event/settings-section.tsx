"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

/** A titled part of a settings section: the title beside it, or above where there is no room. */
export function SettingsSection({
  title,
  className,
  children,
}: {
  title: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6",
        className,
      )}
    >
      <h2 id={id} className="type-subheading px-4 text-balance md:px-0 md:pt-4">
        {title}
      </h2>
      {children}
    </section>
  );
}
