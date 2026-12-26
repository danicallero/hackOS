// #935: mirrors apps/api/src/modules/sponsors/stands.ts (the API keeps the `stand` naming).

import { ApiError } from "./api";
import type { MessageKey } from "./i18n";

export interface StandTag {
  id: number;
  kind: "nfc" | "qr";
  code: string;
  label: string | null;
  createdAt: string;
}

export interface StandSummary {
  enterpriseId: number;
  name: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  visibility: "visible" | "hidden";
  availableFrom: string | null;
  scannable: boolean;
  nfcCount: number;
  qrCount: number;
  latestQrTagId: number | null;
  tags: StandTag[];
}

/** Same encoding as badges (docs/mobile/nfc.md). */
export function normalizeUid(value: string): string {
  return value.replace(/[:\s-]/g, "").toUpperCase();
}

export const UID_PATTERN = /^[0-9A-F]{14}$/;

export const LABEL_MAX = 40;

export const STAND_TAG_COPY = {
  title: "standTagCopyCode",
  failure: "standTagCouldNotCopy",
} as const satisfies { title: MessageKey; failure: MessageKey };

export function displayCode(tag: Pick<StandTag, "kind" | "code">): string {
  return tag.kind === "qr" ? `STAND-…${tag.code.slice(-4)}` : tag.code;
}

export function standQrSvgPath(enterpriseId: number, tagId: number): string {
  return `/api/enterprises/${enterpriseId}/stand-tags/${tagId}/qr.svg`;
}

export function standTagInUseKey(err: unknown): MessageKey | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const usedBy = (err.details as { usedBy?: string } | undefined)?.usedBy;
  if (usedBy === "badge" || usedBy === "ticket") return "standTagInUseBadge";
  if (usedBy === "stand") return "standTagInUseStand";
  return "standTagInUse";
}
