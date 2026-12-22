"use client";

import { useEffect, useState } from "react";

import { BRAND_EVENT_LOCKUP } from "@/lib/brand-artwork";
import { cn } from "@/lib/utils";

export function Brand({
  className,
  showText = true,
}: {
  className?: string;
  /** Leaves only the mark, e.g. for a favicon-sized slot. */
  showText?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-[0.2em] text-2xl font-bold", className)}>
      <BrandMark className="size-[1.3em]" />
      {showText && <span className="tracking-tight">hackOS</span>}
    </span>
  );
}

/**
 * The same mark as the mobile splash screen, fetched from public/icons/brand-mark.svg and
 * recoloured to currentColor.
 */
export function BrandMark({ className }: { className?: string }) {
  const [markup, setMarkup] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/icons/brand-mark.svg")
      .then((res) => {
        if (!res.ok) throw new Error(`brand mark ${res.status}`);
        return res.text();
      })
      .then((svg) => {
        if (cancelled) return;
        setMarkup(
          svg
            .replace(/fill:\s*#[0-9a-fA-F]+/g, "fill:currentColor")
            .replace("<svg ", '<svg width="100%" height="100%" '),
        );
      })
      .catch((error) => {
        // #1114: the mark is decorative, so its slot stays blank.
        console.warn("[brand] mark not loaded", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <span
      className={cn("inline-block text-current", className)}
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: same-origin static asset (public/icons/brand-mark.svg), not user input.
      dangerouslySetInnerHTML={markup ? { __html: markup } : undefined}
    />
  );
}

/** Recoloured through a mask so it follows the theme like the wordmark. */
export function EventLockup({ className }: { className?: string }) {
  const { src, width, height, label } = BRAND_EVENT_LOCKUP;
  const mask = `url("${src}") left center / contain no-repeat`;
  return (
    <span
      role="img"
      aria-label={label}
      className={cn("block h-7 bg-current", className)}
      style={{ aspectRatio: `${width} / ${height}`, mask, WebkitMask: mask }}
    />
  );
}
