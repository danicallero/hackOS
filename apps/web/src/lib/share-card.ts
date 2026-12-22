import { createHash } from "node:crypto";
import { formatDateRangeInZone } from "@hackos/shared/event-time";
import type { Language } from "@hackos/shared/locale";
import en from "@hackos/shared/locales/en/web.json";
import es from "@hackos/shared/locales/es/web.json";
import gl from "@hackos/shared/locales/gl/web.json";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { ApiError, api } from "@/lib/api";
import { textForDisplay } from "@/lib/challenges";
import { DESIGN_SYSTEM_GROUPS, type DesignSystemEntry } from "@/lib/design-system-registry";
import { isLanguage, LANGUAGE_PREFERENCE_KEY, LOCALE_CODES } from "@/lib/locale";
import { SOCIAL_IMAGE_PATH } from "@/lib/metadata";
import { type Destination, destinationOf, encodeDestination } from "@/lib/share-destination";
import { SHARE_NEXT_HEADER, SHARE_PATH_HEADER, SHARE_VIEW_HEADER } from "@/lib/share-headers";

/** H11/H45: built from anonymous public reads only, so nothing private can reach a preview. */
export interface ShareCard {
  /** For the link tags only; the image draws the event lockup. */
  event: string;
  headline: string;
  detail: string | null;
}

interface PublicEvent {
  name: string | null;
  timezone: string;
  eventStartsAt: string | null;
  eventEndsAt: string | null;
  venueName: string | null;
}

interface PublicForm {
  name: string;
  close_at: string | null;
}

interface PublicChallenge {
  id: number;
  title: Partial<Record<string, string>>;
  enterprise: { name: string } | null;
}

const COPY: Record<Language, Record<string, string>> = { en, es, gl };
const PRODUCT = "hackOS";
const PUBLIC_READ = { next: { revalidate: 60 } };

/** Crawlers send neither cookie nor language, so they get the event's default, Spanish. */
export async function shareLanguage(): Promise<Language> {
  const preference = (await cookies()).get(LANGUAGE_PREFERENCE_KEY)?.value;
  if (isLanguage(preference)) return preference;
  const accepted = (await headers())
    .get("accept-language")
    ?.split(",")
    .map((entry) => entry.trim().slice(0, 2).toLowerCase())
    .find(isLanguage);
  return accepted ?? "es";
}

function eventDates(event: PublicEvent, language: Language): string | null {
  return (
    formatDateRangeInZone(
      event.eventStartsAt,
      event.eventEndsAt,
      event.timezone,
      LOCALE_CODES[language],
    ) || null
  );
}

/** Anonymous readers get 403 or 404 for anything not public. */
async function publicRead<T>(path: string): Promise<T | null> {
  try {
    return await api.get<T>(path, PUBLIC_READ);
  } catch (error) {
    if (error instanceof ApiError && [403, 404].includes(error.status)) return null;
    throw error;
  }
}

/** The section a link opens, or the names of all of them. */
function designSystemContent(entry: DesignSystemEntry | null, copy: Record<string, string>) {
  const title = copy.designSystemTitle as string;
  return entry
    ? { headline: (entry.label && copy[entry.label]) ?? entry.name ?? entry.id, detail: title }
    : {
        headline: title,
        detail: DESIGN_SYSTEM_GROUPS.map((group) => copy[group.title]).join(", "),
      };
}

async function recordContent(
  destination: Extract<Destination, { id: number }>,
  event: PublicEvent,
  language: Language,
): Promise<{ headline: string; detail: string | null }> {
  const copy = COPY[language];
  const dates = eventDates(event, language);
  if (destination.kind === "form") {
    const form = await publicRead<PublicForm>(`/api/public/applications/${destination.id}`);
    if (!form) return { headline: copy.myApplications as string, detail: dates };
    const deadline =
      form.close_at &&
      copy.shareRegistrationOpenUntil?.replace(
        "{date}",
        new Intl.DateTimeFormat(LOCALE_CODES[language], {
          day: "numeric",
          month: "long",
          timeZone: event.timezone,
        }).format(new Date(form.close_at)),
      );
    return { headline: form.name, detail: deadline || dates };
  }
  if (destination.kind === "challenge") {
    const list = await publicRead<{ items: PublicChallenge[] }>("/api/public/challenges");
    const challenge = list?.items.find((item) => item.id === destination.id);
    const title = textForDisplay(challenge?.title, language);
    if (!title) return { headline: copy.challenge as string, detail: dates };
    return { headline: title, detail: challenge?.enterprise?.name ?? dates };
  }
  const project = await publicRead<{ name: string }>(`/api/public/projects/${destination.id}`);
  const gallery = copy.projectGallery as string;
  return project
    ? { headline: project.name, detail: gallery }
    : { headline: gallery, detail: dates };
}

/** `available: false` means the API could not be read; callers must not cache that card. */
export async function getShareCard(
  language: Language,
  destination: Destination,
): Promise<{ card: ShareCard; available: boolean }> {
  if (destination.kind === "designSystem") {
    const content = designSystemContent(destination.entry, COPY[language]);
    return { card: { event: PRODUCT, ...content }, available: true };
  }
  try {
    const event = await api.get<PublicEvent>("/api/public/event", PUBLIC_READ);
    const name = event.name?.trim() || PRODUCT;
    if (destination.kind === "home") {
      // The lockup already names the event, so its card leads with the dates.
      const dates = eventDates(event, language);
      return {
        card: { event: name, headline: dates ?? name, detail: event.venueName },
        available: true,
      };
    }
    const content =
      destination.kind === "page"
        ? {
            headline: COPY[language][destination.page] as string,
            detail: eventDates(event, language),
          }
        : await recordContent(destination, event, language);
    return { card: { event: name, ...content }, available: true };
  } catch (error) {
    console.error("[share-card] public data unavailable", error);
    return { card: { event: PRODUCT, headline: PRODUCT, detail: null }, available: false };
  }
}

/** The `v` parameter changes with the card, so crawlers never keep a stale image. */
export function shareImagePath(
  card: ShareCard,
  language: Language,
  destination: Destination,
): string {
  const query = new URLSearchParams({
    lang: language,
    to: encodeDestination(destination),
    v: createHash("sha256").update(JSON.stringify(card)).digest("hex").slice(0, 10),
  });
  return `${SOCIAL_IMAGE_PATH}?${query}`;
}

export async function shareMetadata(destination?: Destination): Promise<Metadata> {
  const request = await headers();
  const target =
    destination ??
    destinationOf(
      request.get(SHARE_PATH_HEADER) ?? "/",
      request.get(SHARE_NEXT_HEADER),
      request.get(SHARE_VIEW_HEADER),
    );
  const language = await shareLanguage();
  const { card } = await getShareCard(language, target);
  const isEvent = target.kind === "home" || card.headline === card.event;
  const title = isEvent ? card.event : `${card.event}: ${card.headline}`;
  const facts =
    isEvent && card.headline !== card.event ? [card.headline, card.detail] : [card.detail];
  const description = facts.filter(Boolean).join(", ") || undefined;
  const image = shareImagePath(card, language, target);
  return {
    description,
    openGraph: {
      type: "website",
      siteName: card.event,
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
