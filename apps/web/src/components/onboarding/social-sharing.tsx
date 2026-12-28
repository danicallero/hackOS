"use client";

import { dateFormat } from "@hackos/shared/intl";
import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { LinkedinLogoIcon } from "@phosphor-icons/react/dist/csr/LinkedinLogo";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { XLogoIcon } from "@phosphor-icons/react/dist/csr/XLogo";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { SegmentedControl } from "@/components/common/segmented-control";
import { JourneyDock } from "@/components/journey/journey-dock";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { Skeleton } from "@/components/ui/skeleton";
import { apiAssetUrl } from "@/lib/directory";
import { saveBlob } from "@/lib/download";
import { useLocale } from "@/lib/i18n";
import { mascotAvatarUrl } from "@/lib/mascot-avatar";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";
import copyFragments from "./social-sharing.locales.json";

/**
 * Drawn in the browser: nothing is sent to an image service and no URL carrying a token is shared.
 * LinkedIn and X cannot receive an image from a link, so their buttons only prefill the caption.
 */

export interface SocialSharingEvent {
  name: string;
  year: number | string;
  dateLabel?: string;
  location?: string;
  hours?: number;
  dates?: { start: string; end: string; timezone: string };
  /** Query and fragment are dropped so no token or tracking parameter can travel with it. */
  url?: string;
  logo?: string;
}

export interface SocialSharingAttendee {
  userId?: string | number;
  displayName: string;
  roleLabel?: string;
  photoUrl?: string | null;
}

export interface SocialSharingProps {
  event: SocialSharingEvent;
  attendee: SocialSharingAttendee;
  onContinue?: () => void;
  className?: string;
  hideTitle?: boolean;
  photoAction?: React.ReactNode;
  guided?: boolean;
  postNote?: React.ReactNode;
}

export type ShareFormat = "landscape" | "square" | "portrait" | "story";

/**
 * Logical sizes: 1200×630 is the 1.91:1 link card of LinkedIn and X, 1080² the
 * feed square, 1080×1350 the Instagram 4:5 portrait and 1080×1920 the 9:16
 * story.
 */
export const SHARE_SIZES: Record<ShareFormat, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};
export const SHARE_SCALE = 2;

/** The Wallet pass palette (docs/design/web.md § Edition standard). A canvas cannot resolve `var()`. */
const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const MONO_FONT = `ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
const FALLBACK_SANS = "system-ui, -apple-system, Segoe UI, sans-serif";

/** The Apple Wallet pass strip (apps/api/assets/apple-wallet/strip@3x.png): lighthouse and HackUDC 2027 wordmark. */
export const SHARE_ART = {
  strip: "/onboarding/pass-strip.png",
  /** The pass's organizer logo (apple-wallet/logo@2x.png), recolored ink for the blue body. */
  organizer: "/onboarding/gpul-logo.png",
  /** Emilia, the seagull of the 404 page: perches on the pass. */
  seagull: "/onboarding/emilia.png",
  /** Emilia's head on the pass blue (cropped from errors/emilia-404.png): the photo when there is none to use. */
  seagullPortrait: "/onboarding/emilia-portrait.png",
};
const STRIP_RATIO = 294 / 1125;

type Copy = (typeof copyFragments)["es"];
type CopyKey = keyof Copy;

/** The name as configured; the year is added only when the name carries none (the edition year can differ from the event dates). */
export function eventTitle(event: Pick<SocialSharingEvent, "name" | "year">): string {
  const year = String(event.year);
  return !year || /\b\d{4}\b/.test(event.name) ? event.name : `${event.name} ${year}`;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

export function dateWithYear(
  event: Pick<SocialSharingEvent, "year" | "dateLabel">,
): string | undefined {
  if (!event.dateLabel) return undefined;
  const year = String(event.year);
  return event.dateLabel.includes(year) ? event.dateLabel : `${event.dateLabel} ${year}`;
}

export function publicEventUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function captionDates(
  language: Language,
  dates: NonNullable<SocialSharingEvent["dates"]>,
): string | null {
  const start = new Date(dates.start);
  const end = new Date(dates.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const part = (date: Date, options: Intl.DateTimeFormatOptions) =>
    dateFormat(language, { ...options, timeZone: dates.timezone }).format(date);
  const copy = copyFragments[language];
  const startMonth = part(start, { month: "long" });
  const endMonth = part(end, { month: "long" });
  const dayLabel = (date: Date) => {
    const day = part(date, { day: "numeric" });
    if (language !== "en") return day;
    const suffix = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" }[
      new Intl.PluralRules("en", { type: "ordinal" }).select(Number(day))
    ];
    return `${day}${suffix}`;
  };
  const startDay = dayLabel(start);
  const endDay = dayLabel(end);
  if (startMonth === endMonth && startDay === endDay) return null;
  return startMonth === endMonth
    ? fill(copy.captionDatesSame, { start: startDay, end: endDay, month: startMonth })
    : fill(copy.captionDatesDiff, { start: startDay, startMonth, end: endDay, endMonth });
}

export function buildCaption(
  language: Language,
  event: Pick<SocialSharingEvent, "name" | "year" | "location" | "url" | "hours" | "dates">,
): string {
  const copy = copyFragments[language];
  const parts = [
    event.hours && event.hours > 0 ? fill(copy.captionHours, { hours: String(event.hours) }) : null,
    event.location ? fill(copy.captionIn, { place: event.location }) : null,
    event.dates ? captionDates(language, event.dates) : null,
  ].filter((part): part is string => Boolean(part));
  const details = parts.join(" ");
  const url = publicEventUrl(event.url);
  return fill(copy.caption, {
    event: eventTitle(event),
    details: details
      ? `\n\n${details.charAt(0).toLocaleUpperCase(language)}${details.slice(1)}.`
      : "",
    link: url ? `\n\n${url.href}` : "",
  });
}

export function linkedInShareUrl(caption: string): string {
  return `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(caption)}`;
}

export function xShareUrl(caption: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(caption)}`;
}

function slug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function shareFileName(
  event: Pick<SocialSharingEvent, "name" | "year">,
  displayName: string,
  format: ShareFormat,
): string {
  return `${[slug(eventTitle(event)), slug(displayName), format].filter(Boolean).join("-")}.png`;
}

type Drawable = CanvasImageSource & { width: number; height: number };

function releaseImage(image: Drawable | null | undefined): void {
  if (image && "close" in image && typeof image.close === "function") image.close();
}

function loadStaticImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`image failed: ${src}`));
    image.src = src;
  });
}

function isAllowedImageUrl(url: string): boolean {
  return /^(https?:|blob:|data:image\/)/i.test(url) || url.startsWith("/");
}

/**
 * Fetched into a blob so the canvas is never tainted and the private photo route is read with the
 * session cookie.
 */
export async function fetchImage(
  url: string,
  credentials: RequestCredentials,
  signal?: AbortSignal,
): Promise<Drawable> {
  if (!isAllowedImageUrl(url)) throw new Error("unsupported image url");
  const href = /^(blob:|data:)/i.test(url) ? url : apiAssetUrl(url);
  const response = await fetch(href, { credentials, signal });
  if (!response.ok) throw new Error(`image request failed (${response.status})`);
  const blob = await response.blob();
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(blob, { imageOrientation: "from-image" });
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await loadStaticImage(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** A failure keeps the fallback stack so the card still renders. */
export async function loadFonts(): Promise<string> {
  const sans =
    (typeof document !== "undefined" && getComputedStyle(document.body).fontFamily) ||
    FALLBACK_SANS;
  try {
    await Promise.all([
      document.fonts.load(`500 24px ${sans}`),
      document.fonts.load(`600 24px ${sans}`),
    ]);
  } catch (error) {
    console.warn("[share-card] fonts not loaded", error);
  }
  return sans;
}

async function loadArt() {
  const seagull = await loadStaticImage(SHARE_ART.seagull).catch(() => null);
  return { seagull };
}

export type CardBand =
  | { kind: "strip"; image: Drawable; organizer: Drawable | null }
  | { kind: "logo"; image: Drawable }
  | { kind: "text" };

async function loadBand(
  event: Pick<SocialSharingEvent, "name" | "logo">,
  signal: AbortSignal,
): Promise<{ band: CardBand; customLogo: Drawable | null }> {
  const custom = event.logo
    ? await fetchImage(event.logo, "same-origin", signal).catch(() => null)
    : null;
  if (custom) return { band: { kind: "logo", image: custom }, customLogo: custom };
  if (/hackudc/i.test(event.name)) {
    const [strip, organizer] = await Promise.all([
      loadStaticImage(SHARE_ART.strip).catch(() => null),
      loadStaticImage(SHARE_ART.organizer).catch(() => null),
    ]);
    if (strip) return { band: { kind: "strip", image: strip, organizer }, customLogo: null };
  }
  return { band: { kind: "text" }, customLogo: null };
}

export interface DrawCardOptions {
  format: ShareFormat;
  eventName: string;
  line: string;
  displayName: string;
  roleLabel?: string;
  date?: string;
  labels: { name: string; role: string };
  photo: Drawable | null;
  mascot?: Drawable;
  mascotBackground?: string;
  band: CardBand;
  host?: string;
  art: { seagull: Drawable | null };
  sansFont: string;
}

type Ctx = CanvasRenderingContext2D;

function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitText(
  ctx: Ctx,
  text: string,
  font: (size: number) => string,
  max: number,
  min: number,
  maxWidth: number,
  maxLines: number,
): { size: number; lines: string[] } {
  for (let size = max; size >= min; size -= 2) {
    ctx.font = font(size);
    const lines = wrap(ctx, text, maxWidth);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
      return { size, lines };
    }
  }
  ctx.font = font(min);
  let lines = wrap(ctx, text, maxWidth);
  // Still too wide at the minimum (an unbreakable word): scale the size to the width.
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (widest > maxWidth && lines.length <= maxLines) {
    const size = Math.max(12, Math.floor((min * maxWidth) / widest));
    ctx.font = font(size);
    lines = wrap(ctx, text, maxWidth);
    return { size, lines };
  }
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth)
      last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
  }
  return { size: min, lines: kept };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The photo tile sits where the Wallet pass puts its QR: a white rounded square. */
function drawPhotoTile(ctx: Ctx, o: DrawCardOptions, r: Rect) {
  const pad = 10;
  ctx.fillStyle = token("--print");
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, 18);
  ctx.fill();
  const inner = { x: r.x + pad, y: r.y + pad, w: r.w - pad * 2, h: r.h - pad * 2 };
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(inner.x, inner.y, inner.w, inner.h, 10);
  ctx.clip();
  const image = o.photo ?? o.mascot;
  ctx.fillStyle = o.mascotBackground ?? token("--brand-blue");
  ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
  if (image) {
    const side = Math.min(image.width, image.height);
    const sx = (image.width - side) / 2;
    const sy = (image.height - side) / 2;
    ctx.drawImage(image, sx, sy, side, side, inner.x, inner.y, inner.w, inner.h);
  }
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

function drawBand(ctx: Ctx, o: DrawCardOptions, r: Rect) {
  const { band } = o;
  if (band.kind === "strip") {
    // The strip's last pixel columns are a lighter edge; crop them out.
    const crop = band.image.width * 0.012;
    ctx.drawImage(band.image, 0, 0, band.image.width - crop, band.image.height, r.x, r.y, r.w, r.h);
    return;
  }
  ctx.fillStyle = token("--brand-cream");
  ctx.fillRect(r.x, r.y, r.w, r.h);
  if (band.kind === "logo") {
    const scale = Math.min((r.w - 80) / band.image.width, (r.h * 0.6) / band.image.height);
    const w = band.image.width * scale;
    const h = band.image.height * scale;
    ctx.drawImage(band.image, r.x + 40, r.y + (r.h - h) / 2, w, h);
    return;
  }
  const fit = fitText(ctx, o.eventName, (s) => `600 ${s}px ${o.sansFont}`, 64, 28, r.w - 80, 1);
  ctx.fillStyle = token("--brand-ink");
  ctx.font = `600 ${fit.size}px ${o.sansFont}`;
  ctx.textBaseline = "middle";
  ctx.fillText(fit.lines[0], r.x + 40, r.y + r.h / 2);
  ctx.textBaseline = "alphabetic";
}

function drawField(
  ctx: Ctx,
  o: DrawCardOptions,
  label: string,
  value: string,
  at: { x: number; y: number; w: number },
  size: number,
  maxLines: number,
): number {
  const labelSize = Math.max(11, Math.round(size * 0.5));
  ctx.fillStyle = token("--brand-red");
  ctx.font = `500 ${labelSize}px ${MONO_FONT}`;
  ctx.fillText(label, at.x, at.y + labelSize);
  const fit = fitText(
    ctx,
    value,
    (s) => `500 ${s}px ${o.sansFont}`,
    size,
    Math.round(size * 0.6),
    at.w,
    maxLines,
  );
  ctx.fillStyle = token("--brand-ink");
  ctx.font = `500 ${fit.size}px ${o.sansFont}`;
  let y = at.y + labelSize + 8;
  for (const line of fit.lines) {
    y += fit.size * 1.1;
    ctx.fillText(line, at.x, y);
  }
  return y - at.y;
}

/** Drawn with its top-left at the origin; the caller positions and tilts it. */
function drawPass(ctx: Ctx, o: DrawCardOptions, w: number) {
  const h = w * (1165 / 838);
  const pad = w * 0.06;
  ctx.fillStyle = token("--brand-blue");
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, w * 0.04);
  ctx.fill();

  const headerH = w * 0.19;
  if (o.band.kind === "strip" && o.band.organizer) {
    const logo = o.band.organizer;
    const lh = headerH * 0.56;
    ctx.drawImage(logo, pad, (headerH - lh) / 2 + w * 0.01, (logo.width / logo.height) * lh, lh);
  }
  if (o.date) {
    const right = fitText(ctx, o.date, (s) => `500 ${s}px ${MONO_FONT}`, w * 0.04, 10, w * 0.5, 1);
    ctx.font = `500 ${right.size}px ${MONO_FONT}`;
    ctx.fillStyle = token("--brand-ink");
    ctx.textAlign = "right";
    ctx.fillText(right.lines[0], w - pad, headerH / 2 + right.size * 0.4);
    ctx.textAlign = "left";
  }

  const bandH = Math.round(w * STRIP_RATIO);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerH, w, bandH);
  ctx.clip();
  drawBand(ctx, o, { x: 0, y: headerH, w, h: bandH });
  ctx.restore();

  const fieldsY = headerH + bandH + w * 0.05;
  const inner = w - pad * 2;
  const nameW = o.roleLabel ? inner * 0.58 : inner;
  drawField(ctx, o, o.labels.name, o.displayName, { x: pad, y: fieldsY, w: nameW }, w * 0.062, 2);
  if (o.roleLabel) {
    const roleX = pad + inner * 0.62;
    drawField(
      ctx,
      o,
      o.labels.role,
      o.roleLabel,
      { x: roleX, y: fieldsY, w: inner * 0.38 },
      w * 0.062,
      2,
    );
  }

  const tile = w * 0.5;
  drawPhotoTile(ctx, o, { x: (w - tile) / 2, y: h - tile - w * 0.1, w: tile, h: tile });
}

function drawSeagull(ctx: Ctx, o: DrawCardOptions, passW: number, height: number, along: number) {
  const gull = o.art.seagull;
  if (!gull) return;
  const w = (gull.width / gull.height) * height;
  ctx.drawImage(gull, passW * along, -height + 4, w, height);
}

/**
 * Story keeps the top ~250 px and bottom ~340 px free of content (the bands Instagram overlays);
 * portrait and square keep a margin against the 3:4 profile-grid crop
 * (docs/web/onboarding.md § Social sharing).
 */
const STACK_LAYOUT = {
  portrait: {
    top: 84,
    bottom: 1290,
    kicker: 40,
    name: 104,
    role: 42,
    passMax: 640,
    gull: 130,
    host: 38,
  },
  story: {
    top: 250,
    bottom: 1730,
    kicker: 36,
    name: 88,
    role: 38,
    passMax: 900,
    gull: 130,
    host: 44,
  },
} as const;

interface PosterRow {
  text: string;
  font: string;
  color: string;
  lineHeight: number;
}

function posterRows(
  ctx: Ctx,
  o: DrawCardOptions,
  maxWidth: number,
  sizes: { kicker: number; name: number; role: number },
  nameLines: number,
  kickerLines: number,
): PosterRow[] {
  const sans = (weight: number, size: number) => `${weight} ${size}px ${o.sansFont}`;
  const rows: PosterRow[] = [];
  const kicker = fitText(ctx, o.line, (s) => sans(700, s), sizes.kicker, 24, maxWidth, kickerLines);
  for (const text of kicker.lines) {
    rows.push({
      text,
      font: sans(700, kicker.size),
      color: token("--brand-blue"),
      lineHeight: kicker.size * 1.1,
    });
  }
  const name = fitText(
    ctx,
    o.displayName,
    (s) => sans(700, s),
    sizes.name,
    44,
    maxWidth,
    nameLines,
  );
  rows.push({ text: "", font: "", color: "", lineHeight: sizes.kicker * 0.6 });
  for (const text of name.lines) {
    rows.push({
      text,
      font: sans(700, name.size),
      color: token("--brand-cream"),
      lineHeight: name.size * 1.08,
    });
  }
  if (o.roleLabel) {
    const role = fitText(ctx, o.roleLabel, (s) => sans(500, s), sizes.role, 20, maxWidth, 1);
    rows.push({
      text: role.lines[0],
      font: sans(500, role.size),
      color: token("--brand-blue"),
      lineHeight: role.size * 1.5,
    });
  }
  return rows;
}

function drawPosterRows(
  ctx: Ctx,
  rows: PosterRow[],
  x: number,
  top: number,
  align: "left" | "center",
) {
  let y = top;
  ctx.textAlign = align;
  for (const row of rows) {
    y += row.lineHeight;
    if (!row.text) continue;
    ctx.font = row.font;
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, x, y);
  }
  ctx.textAlign = "left";
}

/** Logical units; the caller applies the 2x scale. */
export function drawShareCard(ctx: Ctx, o: DrawCardOptions): void {
  const { width, height } = SHARE_SIZES[o.format];
  ctx.fillStyle = token("--brand-ink");
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const sans = (weight: number, size: number) => `${weight} ${size}px ${o.sansFont}`;
  const drawHost = (
    x: number,
    y: number,
    size: number,
    maxWidth: number,
    align: "left" | "center",
  ) => {
    if (!o.host) return;
    const host = fitText(ctx, o.host, (s) => sans(600, s), size, 18, maxWidth, 1);
    ctx.fillStyle = token("--brand-blue");
    ctx.font = sans(600, host.size);
    ctx.textAlign = align;
    ctx.fillText(host.lines[0], x, y);
    ctx.textAlign = "left";
  };

  if (o.format === "landscape" || o.format === "square") {
    const wide = o.format === "landscape";
    const margin = wide ? 72 : 64;
    const passW = wide ? 352 : 470;
    const passH = passW * (1165 / 838);
    const gull = wide ? 115 : 140;
    const textW = wide ? 658 : width - margin - passW - 64 - 56;
    const rows = posterRows(
      ctx,
      o,
      textW,
      wide ? { kicker: 36, name: 84, role: 36 } : { kicker: 34, name: 92, role: 38 },
      wide ? 2 : 3,
      2,
    );
    const groupTop = (height - (gull + passH + 70)) / 2 - 30;
    drawPosterRows(ctx, rows, margin, wide ? 128 : 64, "left");
    const passCenter = {
      x: width - 64 - passW / 2 - (wide ? 14 : 0),
      y: (wide ? 125 : groupTop + gull) + passH / 2,
    };
    ctx.save();
    ctx.translate(passCenter.x, passCenter.y);
    ctx.rotate(3 * (Math.PI / 180));
    ctx.translate(-passW / 2, -passH / 2);
    drawPass(ctx, o, passW);
    drawSeagull(ctx, o, passW, gull, 0.62);
    ctx.restore();
    if (wide) drawHost(margin, height - 56, 30, textW, "left");
    else drawHost(passCenter.x, passCenter.y + passH / 2 + 64, 30, passW, "center");
    return;
  }

  const layout = STACK_LAYOUT[o.format];
  const margin = 72;
  const textW = width - margin * 2;
  const rows = posterRows(ctx, o, textW, layout, 1, 1);
  const textH = rows.reduce((sum, r) => sum + r.lineHeight, 0);
  // The story tilts its pass, whose lower-left corner dips, so it needs a taller strip for the host.
  const hostBlock = o.host ? layout.host * (o.format === "story" ? 3.4 : 2.2) : 20;
  if (o.format === "story") {
    const tilt = -3 * (Math.PI / 180);
    drawPosterRows(ctx, rows, margin, layout.top, "left");
    const textBottom = layout.top + textH;
    const bottom = layout.bottom - hostBlock;
    let w = Math.min(layout.passMax, width - margin * 2);
    while (w > 300 && bottom - w * (1165 / 838) * Math.cos(tilt) < textBottom + layout.gull * 0.9) {
      w -= 4;
    }
    ctx.save();
    ctx.translate(width - margin, bottom);
    ctx.rotate(tilt);
    ctx.translate(-w, -w * (1165 / 838));
    drawPass(ctx, o, w);
    drawSeagull(ctx, o, w, layout.gull, 0.8);
    ctx.restore();
    const dip = w * Math.sin(-tilt);
    drawHost(
      width - margin - (w * Math.cos(tilt)) / 2,
      bottom + dip / 2 + layout.host * 2.4,
      layout.host,
      w,
      "center",
    );
    return;
  }
  const region = layout.bottom - layout.top;
  const fitPass = (gap: number) =>
    Math.min(layout.passMax, (region - textH - gap - hostBlock) / (1165 / 838));
  // The seagull stands on the pass's top-right; short text lets the pass rise
  // beside it, a text line that reaches that corner needs the full clearance.
  let widest = 0;
  for (const row of rows) {
    if (!row.text) continue;
    ctx.font = row.font;
    widest = Math.max(widest, ctx.measureText(row.text).width);
  }
  let gap = layout.gull * 0.3;
  let passW = fitPass(gap);
  if (margin + widest > width - margin - passW * 0.28) {
    gap = layout.gull + 8;
    passW = fitPass(gap);
  }
  const passH = passW * (1165 / 838);
  const content = textH + gap + passH + hostBlock;
  const top = layout.top + (region - content) / 2;

  drawPosterRows(ctx, rows, margin, top, "left");
  const passTop = top + textH + gap;
  ctx.save();
  ctx.translate(width - margin - passW / 2, passTop + passH / 2);
  ctx.rotate(-2 * (Math.PI / 180));
  ctx.translate(-passW / 2, -passH / 2);
  drawPass(ctx, o, passW);
  drawSeagull(ctx, o, passW, layout.gull, 0.8);
  ctx.restore();
  drawHost(
    width - margin - passW / 2,
    passTop + passH + layout.host * 1.7,
    layout.host,
    passW,
    "center",
  );
}

export function createShareCanvas(format: ShareFormat): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const { width, height } = SHARE_SIZES[format];
  canvas.width = width * SHARE_SCALE;
  canvas.height = height * SHARE_SCALE;
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("canvas export failed"))),
      "image/png",
    );
  });
}

export async function renderShareImage(options: DrawCardOptions): Promise<Blob> {
  const canvas = createShareCanvas(options.format);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unsupported");
  ctx.scale(SHARE_SCALE, SHARE_SCALE);
  drawShareCard(ctx, options);
  return canvasToBlob(canvas);
}

/** H15: shared with the preview after confirming a place, so both show the same artwork. */
export function useShareImage(
  event: SocialSharingEvent,
  attendee: SocialSharingAttendee,
  format: ShareFormat,
): { render: RenderState; retry: () => void } {
  const { language } = useLocale();
  const [render, setRender] = useState<RenderState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const title = eventTitle(event);
  const date = dateWithYear(event);

  // The decoded photo survives format switches; only a changed source reloads
  // it. This ref owns exactly one bitmap: it is closed when replaced, when the
  // photo goes away, and on unmount. A fetch that finishes after its run was
  // aborted closes its own bitmap instead of caching it.
  const photoCache = useRef<{ url: string; image: Drawable } | null>(null);
  const releasePhoto = useCallback(() => {
    releaseImage(photoCache.current?.image);
    photoCache.current = null;
  }, []);
  useEffect(() => releasePhoto, [releasePhoto]);

  useEffect(() => {
    void attempt;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setRender({ status: "loading" });
    (async () => {
      if (photoCache.current && photoCache.current.url !== attendee.photoUrl) releasePhoto();
      let customLogo: Drawable | null = null;
      try {
        const [sansFont, loaded, art] = await Promise.all([
          loadFonts(),
          loadBand({ name: event.name, logo: event.logo }, controller.signal),
          loadArt(),
        ]);
        customLogo = loaded.customLogo;
        let photo: Drawable | null = null;
        let photoFailed = false;
        if (attendee.photoUrl && photoCache.current?.url === attendee.photoUrl) {
          photo = photoCache.current.image;
        } else if (attendee.photoUrl) {
          try {
            const fetched = await fetchImage(attendee.photoUrl, "include", controller.signal);
            if (controller.signal.aborted) {
              releaseImage(fetched);
            } else {
              releasePhoto();
              photo = fetched;
              photoCache.current = { url: attendee.photoUrl, image: fetched };
            }
          } catch {
            // A failed photo is retried on the next render, never cached.
            photoFailed = !controller.signal.aborted;
          }
        }
        const mascot = photo
          ? undefined
          : await loadStaticImage(mascotAvatarUrl(attendee.userId, attendee.displayName));
        if (controller.signal.aborted) return;
        const blob = await renderShareImage({
          format,
          eventName: title,
          line: fill(copyFragments[language].cardLine, { event: title }),
          labels: {
            name: copyFragments[language].labelName,
            role: copyFragments[language].labelRole,
          },
          displayName: attendee.displayName,
          roleLabel: attendee.roleLabel,
          date,
          photo,
          mascot,
          mascotBackground: mascotAvatarChoice(attendee.userId, attendee.displayName).background,
          band: loaded.band,
          host:
            [publicEventUrl(event.url)?.host, event.location].filter(Boolean).join(", ") ||
            undefined,
          art,
          sansFont,
        });
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setRender({ status: "ready", blob, url: objectUrl, photoFailed });
      } finally {
        releaseImage(customLogo);
      }
    })().catch(() => {
      if (!controller.signal.aborted) setRender({ status: "error" });
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    format,
    language,
    attempt,
    title,
    date,
    event.location,
    event.name,
    event.logo,
    event.url,
    attendee.displayName,
    attendee.roleLabel,
    attendee.photoUrl,
    attendee.userId,
    releasePhoto,
  ]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { render, retry };
}

export type RenderState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; blob: Blob; url: string; photoFailed: boolean };

/**
 * The share step: one preview, Download as the primary action, the networks
 * behind a Share menu. Structure follows the Wallet pass on the profile
 * (bounded surface, official artwork, quiet secondary actions).
 */
export function SocialSharing({
  event,
  attendee,
  onContinue,
  className,
  hideTitle = false,
  photoAction,
  guided = false,
  postNote,
}: SocialSharingProps) {
  const { language } = useLocale();
  const copy = copyFragments[language];
  const text = (key: CopyKey, values: Record<string, string> = {}) => fill(copy[key], values);
  const ids = useId();
  const [format, setFormat] = useState<ShareFormat>("landscape");
  const [acted, setActed] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);

  const title = eventTitle(event);
  const caption = buildCaption(language, event);
  const fileName = shareFileName(event, attendee.displayName, format);
  const { render, retry } = useShareImage(event, attendee, format);

  const blob = render.status === "ready" ? render.blob : null;
  useEffect(() => {
    if (!blob || typeof navigator === "undefined" || !navigator.canShare) {
      setCanShareFile(false);
      return;
    }
    const file = new File([blob], fileName, { type: "image/png" });
    setCanShareFile(navigator.canShare({ files: [file] }));
  }, [blob, fileName]);

  /** A phone offers "save image" in its share sheet, which puts it in the gallery. */
  const prefersGallery = () =>
    canShareFile &&
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: coarse)").matches === true;

  const saveAsFile = () => {
    if (!blob) return false;
    try {
      saveBlob(blob, fileName);
      return true;
    } catch {
      return false;
    }
  };

  const download = async () => {
    if (!blob) return;
    if (prefersGallery()) {
      try {
        await navigator.share({ files: [new File([blob], fileName, { type: "image/png" })] });
        setActed(true);
        return;
      } catch (error) {
        // Dismissing the sheet is a choice, not a failure; anything else falls back to a file.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    if (saveAsFile()) {
      setActed(true);
      toast.success(copy.downloaded, { compactTitle: copy.download });
    } else {
      toast.error(copy.downloadFailed, copy.download);
    }
  };

  /** LinkedIn and X cannot receive the image from a link: save it and copy the text first, then open the network. */
  const shareOnNetwork =
    (target: string, network: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      // The text is copied while this page still has focus, then the image is saved.
      const copying = navigator.clipboard?.writeText(caption).then(
        () => true,
        () => false,
      );
      const saved = saveAsFile();
      setActed(true);
      void Promise.resolve(copying ?? false).then((copied) => {
        if (saved && copied) {
          toast.success(text("networkReady", { network }), { compactTitle: network });
          return;
        }
        const failures = [!saved && copy.downloadFailed, !copied && copy.copyFailed];
        toast.error(failures.filter(Boolean).join(" "), network);
      });
      // The tab is opened inside the click so a pop-up blocker allows it.
      if (!window.open(target, "_blank", "noopener,noreferrer")) window.location.assign(target);
    };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setActed(true);
      toast.success(copy.copied, { compactTitle: copy.copy });
    } catch {
      toast.error(copy.copyFailed, copy.copy);
    }
  };

  const nativeShare = async () => {
    if (!blob) return;
    try {
      await navigator.share({
        files: [new File([blob], fileName, { type: "image/png" })],
        text: caption,
      });
      setActed(true);
    } catch (error) {
      // Dismissing the system sheet is not an error.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.error(copy.downloadFailed, copy.share);
      }
    }
  };

  const size = SHARE_SIZES[format];
  const formats: { value: ShareFormat; label: string }[] = [
    { value: "landscape", label: copy.formatLandscape },
    { value: "square", label: copy.formatSquare },
    { value: "portrait", label: copy.formatPortrait },
    { value: "story", label: copy.formatStory },
  ];

  const fullWidth = guided ? "w-full" : undefined;
  const figureEl = (
    <figure
      className={cn(
        "w-full overflow-hidden rounded-frame border",
        // docs/design/ui-standard.md §1: nothing is centred; only the guided step's column centres its pass.
        guided && "mx-auto",
        format === "square" && "max-w-sm",
        format === "portrait" && "max-w-xs",
        format === "story" && "max-w-60",
      )}
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
      aria-busy={render.status === "loading"}
    >
      {render.status === "ready" && (
        // biome-ignore lint/performance/noImgElement: a generated blob URL, not an optimisable asset.
        <img
          src={render.url}
          alt={text("previewAlt", { event: title, name: attendee.displayName })}
          className="size-full object-contain"
        />
      )}
      {render.status === "loading" && (
        <Skeleton role="status" aria-label={copy.generating} className="size-full rounded-none" />
      )}
      {render.status === "error" && (
        <div className="flex size-full flex-col items-center justify-center gap-3 p-4 text-center">
          <FieldError>{copy.renderError}</FieldError>
          <Button variant="outline" onClick={retry}>
            {copy.retry}
          </Button>
        </div>
      )}
    </figure>
  );
  const photoNote = (
    <>
      {render.status === "ready" && render.photoFailed && (
        <p role="status" className="type-meta">
          {copy.photoFallback}
        </p>
      )}
    </>
  );
  const formatPicker = (
    <SegmentedControl
      label={copy.format}
      value={format}
      onValueChange={setFormat}
      items={formats}
    />
  );
  const shareMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={!blob} className={fullWidth}>
          <ShareNetworkIcon aria-hidden />
          {copy.shareMenu}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="type-meta font-normal text-pretty">
          {copy.attachNote}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a
            href={linkedInShareUrl(caption)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={shareOnNetwork(linkedInShareUrl(caption), copy.linkedin)}
          >
            <LinkedinLogoIcon aria-hidden />
            {copy.linkedin}
            <NewTabNote />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href={xShareUrl(caption)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={shareOnNetwork(xShareUrl(caption), copy.x)}
          >
            <XLogoIcon aria-hidden />
            {copy.x}
            <NewTabNote />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copyCaption()}>
          <CopyIcon aria-hidden />
          {copy.copy}
        </DropdownMenuItem>
        {canShareFile && (
          <DropdownMenuItem onSelect={() => void nativeShare()}>
            <ShareNetworkIcon aria-hidden />
            {copy.share}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const downloadButton = (
    <Button
      // In the journey Continue is the step's one primary; on its own the download leads.
      variant={guided || acted ? "outline" : "default"}
      onClick={() => void download()}
      disabled={!blob}
      className={fullWidth}
    >
      <DownloadSimpleIcon aria-hidden />
      {copy.download}
    </Button>
  );
  // The step is done once an image left the page; skipping it is the stage's exit.
  const guidedDock = onContinue && (
    <JourneyDock primary={{ label: copy.continue, disabled: !acted, onClick: onContinue }} />
  );
  const heading = (
    <h2 id={`${ids}-title`} className={hideTitle ? "sr-only" : "type-section-title"}>
      {copy.title}
    </h2>
  );

  if (guided)
    return (
      <section
        aria-labelledby={`${ids}-title`}
        className={cn("w-full space-y-(--space-within-section)", className)}
      >
        {heading}
        <div className="grid items-start gap-(--space-within-section)">
          <div className="space-y-2">
            {figureEl}
            {photoNote}
          </div>
          <div className="space-y-4">
            <ol className="space-y-(--space-within-section)">
              <GuidedStep n={1} label={copy.format}>
                {formatPicker}
              </GuidedStep>
              <GuidedStep n={2} label={copy.stepPhoto}>
                {photoAction}
              </GuidedStep>
              <GuidedStep n={3} label={copy.stepPost}>
                <div className="flex flex-col-reverse gap-2">
                  {shareMenu}
                  {downloadButton}
                </div>
              </GuidedStep>
            </ol>
            {postNote}
          </div>
        </div>
        {guidedDock}
      </section>
    );

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className={cn("w-full max-w-xl space-y-4", className)}
    >
      {heading}
      {figureEl}
      {photoNote}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        {formatPicker}
        {photoAction}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {shareMenu}
        {downloadButton}
      </div>
    </section>
  );
}

function GuidedStep({
  n,
  label,
  children,
}: {
  n: number;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <li className="space-y-2">
      <p className="type-label flex items-center gap-2">
        <span className="bg-primary/10 text-primary flex size-5 items-center justify-center rounded-full text-xs tabular-nums">
          {n}
        </span>
        {label}
      </p>
      {children}
    </li>
  );
}
