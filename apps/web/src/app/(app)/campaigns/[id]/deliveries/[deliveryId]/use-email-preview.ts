"use client";

import type {
  CampaignAsset,
  CampaignDelivery,
  CampaignEmailContent,
  CampaignEmailPreview,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useEffect, useRef, useState } from "react";
import { apiFile } from "@/lib/api";
import { deliveriesApi, deliveryItems } from "@/lib/campaign-deliveries";
import { linkedFonts, shownImages } from "@/lib/campaign-email-page";
import { campaignFilePath } from "@/lib/campaign-pieces";

/** The API makes 30 a minute for one person, so writing without a rest never spends them. */
export const PREVIEW_PAUSE_MS = 2_500;
/** Going back to a language, or undoing, shows what was already made. */
const REMEMBERED = 10;

export interface LoadedPreview {
  page: CampaignEmailPreview;
  /** Each image and font of the page, by its address in the email, as data the frame can show. */
  images: Map<string, string>;
  failures: { assetId: number; error: unknown }[];
}

const asData = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("The image could not be read"));
    reader.readAsDataURL(file);
  });

/** The frame has no origin of its own, so the browser would refuse it a font by its address. */
async function fontAsData(url: string, signal: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(new URL(url).pathname, { signal });
    return response.ok ? await asData(await response.blob()) : null;
  } catch {
    // The email names another font to use without this one, as a mail app does.
    return null;
  }
}

/** The fonts the page links, by their address in it. */
export async function fontsOf({ html }: CampaignEmailPreview, signal: AbortSignal) {
  const fonts = new Map<string, string>();
  for (const url of linkedFonts(html)) {
    const font = await fontAsData(url, signal);
    if (font) fonts.set(url, font);
  }
  return fonts;
}

export function useEmailPreview(
  { campaignId, id }: CampaignDelivery,
  {
    language,
    content,
    files,
    placeLink,
  }: {
    language: Language;
    /** Null when there is nothing the API could show. */
    content: CampaignEmailContent | null;
    files: readonly CampaignAsset[];
    /** Whether some of its recipients get the link to give back their place (H15). */
    placeLink: boolean;
  },
) {
  const [shown, setShown] = useState<{ key: string; preview: LoadedPreview } | null>(null);
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const made = useRef(new Map<string, LoadedPreview>());
  const read = useRef(new Map<number, string>());
  const askedLanguage = useRef<Language | null>(null);
  const body = content && {
    language,
    content,
    items: deliveryItems(files),
    placeLink,
  };
  const key = JSON.stringify(body);
  const request = useRef(body);
  request.current = body;

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is a retry nonce that asks again.
  useEffect(() => {
    const asked = request.current;
    if (!asked) return;
    const known = made.current.get(key);
    if (known) {
      setShown({ key, preview: known });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;

    async function image(assetId: number) {
      const known = read.current.get(assetId);
      if (known) return known;
      const data = await asData(await apiFile(campaignFilePath(campaignId, assetId), signal));
      read.current.set(assetId, data);
      return data;
    }

    async function load(ask: NonNullable<typeof asked>): Promise<LoadedPreview> {
      const page = await deliveriesApi.preview({ campaignId, id }, ask, signal);
      const preview: LoadedPreview = { page, images: new Map(), failures: [] };
      for (const { assetId, url } of shownImages(page)) {
        try {
          preview.images.set(url, await image(assetId));
        } catch (error) {
          preview.failures.push({ assetId, error });
        }
      }
      for (const [url, font] of await fontsOf(page, signal)) preview.images.set(url, font);
      return preview;
    }

    const timer = setTimeout(
      () => {
        askedLanguage.current = asked.language;
        load(asked).then(
          (preview) => {
            if (signal.aborted) return;
            if (preview.failures.length === 0) made.current.set(key, preview);
            const [oldest] = made.current.keys();
            if (made.current.size > REMEMBERED && oldest) made.current.delete(oldest);
            setShown({ key, preview });
            setFailure(null);
          },
          (error) => {
            if (!signal.aborted) setFailure({ key, error });
          },
        );
      },
      askedLanguage.current === asked.language ? PREVIEW_PAUSE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [campaignId, id, key, attempt]);

  const error = failure?.key === key ? failure.error : null;
  const isCurrent = shown?.key === key;
  // Another language's email must not be taken for this one while it loads.
  const isSameLanguage = shown !== null && shown.preview.page.language === language;
  return {
    preview: body && (isCurrent || isSameLanguage) ? (shown?.preview ?? null) : null,
    updating: body !== null && !isCurrent && error === null,
    error,
    retry: () => {
      askedLanguage.current = null;
      setFailure(null);
      setAttempt((current) => current + 1);
    },
  };
}
