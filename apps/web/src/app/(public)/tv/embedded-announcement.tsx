"use client";

import { MegaphoneIcon } from "@phosphor-icons/react/dist/csr/Megaphone";
import { announcementContent } from "@/components/public/announcement-content";
import type { PublicAnnouncement } from "@/components/public/public-types";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MarqueeText } from "./marquee-text";
import { TV_TONE } from "./tv-blocks";

/** Full width under the top bar in every mode: heads in a full room hide the bottom of a wall. */
export function EmbeddedAnnouncement({ announcement }: { announcement: PublicAnnouncement }) {
  const { language } = useLocale();
  const content = announcementContent(announcement, language);
  return (
    <article
      role="status"
      className={cn(
        TV_TONE.red,
        "flex shrink-0 items-center gap-[2em] border-b-[0.14em] border-(--brand-ink) px-[1.5em] py-[1.1em]",
      )}
    >
      <MegaphoneIcon weight="fill" className="size-[5em] shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-[3.2em] leading-tight font-bold">
          <MarqueeText text={content.title} />
        </h2>
        {content.body && (
          <p className="text-[2em] leading-snug font-medium">
            <MarqueeText text={content.body} />
          </p>
        )}
      </div>
    </article>
  );
}
