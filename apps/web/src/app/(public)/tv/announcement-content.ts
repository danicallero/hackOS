import type { PublicAnnouncement } from "@/components/public/public-types";
import type { Language } from "@/lib/types";

/** Base fields fill gaps per field, so an incomplete translation never blanks the TV. */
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
