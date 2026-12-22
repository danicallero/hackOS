import { logoBorderFilled, logoTouchesEdge } from "@hackos/shared/image-color";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PublicScheduleItem } from "@/lib/logistics";

/** H44; challenges only once revealed (H45), activities by H59 visibility. */
export interface CompanyProfile {
  id: number;
  name: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  website: string | null;
  description: string | null;
  /** H44: prefer it over `description`. */
  descriptionTranslations?: Record<string, string>;
  representatives: {
    userId: number;
    name: string;
    firstName: string;
    surname: string | null;
    avatarUrl: string | null;
  }[];
  challenges: { id: number; title: string; summary: string | null }[];
  activities: PublicScheduleItem[];
}

/** H44. */
export function companyDescription(
  company: { description: string | null; descriptionTranslations?: Record<string, string> },
  language: string,
): string | null {
  return company.descriptionTranslations?.[language] || company.description || null;
}

export function fetchCompanyProfile(id: number, signal?: AbortSignal): Promise<CompanyProfile> {
  return api.get<CompanyProfile>(`/api/enterprises/${id}/profile`, { signal }).then((profile) => ({
    ...profile,
    representatives: profile.representatives ?? [],
    challenges: profile.challenges ?? [],
    activities: profile.activities ?? [],
  }));
}

const HEX = /^#[0-9a-f]{6}$/i;

/** `--hero-mix` lets dark mode soften the wash. */
export function heroGradient(color: string | null | undefined): string {
  const base = color && HEX.test(color) ? color : "var(--hero-default)";
  return `linear-gradient(to bottom, color-mix(in srgb, ${base} var(--hero-mix, 40%), transparent) 0%, transparent 100%)`;
}

/** H44. */
export function companyAmbient(logo: {
  logoUrl: string | null | undefined;
  logoNegativeUrl?: string | null;
}) {
  const light = logo.logoUrl;
  if (!light) return undefined;
  const dark = logo.logoNegativeUrl ?? light;
  return { urls: [...new Set([light, dark])], active: light, activeDark: dark };
}

/** H44. */
interface LogoAnalysis {
  bleed: boolean;
  border: LogoBorder;
}

/** "filled" artwork brings its own background; "unknown" pixels could not be read. */
export type LogoBorder = "clear" | "filled" | "unknown";

const UNREADABLE: LogoAnalysis = { bleed: false, border: "unknown" };
const analysisCache = new Map<string, LogoAnalysis>();

/** A tainted canvas reads as no bleed. */
function sampleLogo(img: HTMLImageElement): LogoAnalysis {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return UNREADABLE;
  ctx.drawImage(img, 0, 0, size, size);
  try {
    const pixels = ctx.getImageData(0, 0, size, size).data;
    return {
      bleed: logoTouchesEdge(pixels, size, size),
      border: logoBorderFilled(pixels, size, size) ? "filled" : "clear",
    };
  } catch {
    return UNREADABLE; // tainted canvas: the logo host sends no CORS headers
  }
}

const inFlight = new Map<string, Promise<LogoAnalysis>>();

function readLogo(url: string): Promise<LogoAnalysis> {
  const pending = inFlight.get(url);
  if (pending) return pending;
  const promise = new Promise<LogoAnalysis>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(sampleLogo(img));
    img.onerror = () => resolve(UNREADABLE);
    img.src = url;
  }).then((analysis) => {
    analysisCache.set(url, analysis);
    inFlight.delete(url);
    return analysis;
  });
  inFlight.set(url, promise);
  return promise;
}

/** So the company page opens with its logo tile already sized. */
export function precomputeLogoColor(url: string | null | undefined): void {
  if (!url || analysisCache.has(url) || inFlight.has(url) || typeof window === "undefined") return;
  const run = () => void readLogo(url);
  if ("requestIdleCallback" in window) window.requestIdleCallback(run);
  else setTimeout(run, 200);
}

function useLogoAnalysis(url: string | null | undefined) {
  const [analysis, setAnalysis] = useState<{ url: string; value: LogoAnalysis } | null>(() => {
    const cached = url ? analysisCache.get(url) : undefined;
    return url && cached ? { url, value: cached } : null;
  });
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const cached = analysisCache.get(url);
    void (cached ? Promise.resolve(cached) : readLogo(url)).then((value) => {
      if (!cancelled)
        setAnalysis((current) => (current?.value === value ? current : { url, value }));
    });
    return () => {
      cancelled = true;
    };
  }, [url]);
  return analysis && analysis.url === url ? analysis.value : undefined;
}

/** H44: such a logo needs a margin in its tile. */
export function useLogoBleed(url: string | null | undefined): boolean {
  return useLogoAnalysis(url)?.bleed ?? false;
}

/** Undefined until the logo has been read. */
export function useLogoBorder(url: string | null | undefined): LogoBorder | undefined {
  return useLogoAnalysis(url)?.border;
}
