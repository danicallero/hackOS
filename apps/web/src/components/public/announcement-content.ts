import type { Language } from "@/lib/types";
import type { PublicAnnouncement } from "./public-types";

/** Base fields fill gaps per field, so an incomplete translation never blanks a screen or the site. */
export function announcementContent(
  announcement: PublicAnnouncement,
  language: Language,
): { title: string; body: string } {
  const translated = announcement.translations?.[language];
  return {
    title: translated?.title.trim() || announcement.title,
    body: translated?.body.trim() || announcement.body,
  };
}
