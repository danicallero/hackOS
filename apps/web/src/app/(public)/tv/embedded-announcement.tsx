"use client";

import type { PublicAnnouncement } from "@/components/public/public-types";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { announcementContent } from "./announcement-content";
import { MarqueeText } from "./marquee-text";
import { TV_OUTLINE, TV_TONE } from "./tv-blocks";

/** A compact, always-readable integrated notice. The full-screen variant is
 * selected by the display shell before any mode renders; this one deliberately
 * lives inside each view so it never covers operational content. */
export function EmbeddedAnnouncement({
  announcement,
  compact = false,
}: {
  announcement: PublicAnnouncement;
  compact?: boolean;
}) {
  const { language } = useLocale();
  const content = announcementContent(announcement, language);
  return (
    <article
      className={cn(TV_TONE.yellow, TV_OUTLINE, "min-w-0 p-[0.9em]", compact && "p-[0.7em]")}
    >
      <h2
        className={cn(
          "font-display text-[1.25em] font-bold text-balance",
          compact && "text-[1.1em]",
        )}
      >
        <MarqueeText text={content.title} />
      </h2>
      {content.body && (
        <p className={cn("mt-[0.25em] text-[0.95em] opacity-80", compact && "text-[0.85em]")}>
          <MarqueeText text={content.body} />
        </p>
      )}
    </article>
  );
}
