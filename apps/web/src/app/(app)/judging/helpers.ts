/** H29-H40 */

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Question } from "@hackos/shared/questions";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import type { Translate } from "@/lib/i18n";
import type { QueueEntry } from "@/lib/queue";
import type { Language } from "@/lib/types";

/** Shared identity: a fresh `[]` per render would retrigger dependent effects forever. */
export const EMPTY_PANEL: Question[] = [];

export function challengeName(
  t: Translate,
  challenge?: Challenge | null,
  fallback?: number,
  language?: Language,
): string {
  return challenge
    ? textForDisplay(challenge.title, language)
    : fallback
      ? t("challengeFallbackNumber", { id: fallback })
      : "";
}

export function entryLabel(entry: QueueEntry, t: Translate): string {
  return entry.repo_name ?? t("repoNumber", { id: entry.repo_id });
}

export function judgeName(
  judge: { name?: string | null; surname?: string | null } | null,
  t: Translate,
): string {
  return `${judge?.name ?? t("judgeFallback")} ${judge?.surname ?? ""}`.trim();
}

export function secondsLabel(value: number | null | undefined): string {
  if (value == null) return "";
  const rounded = Math.floor(value);
  const sign = rounded < 0 ? "-" : "";
  const absolute = Math.abs(rounded);
  const minutes = Math.floor(absolute / 60);
  const seconds = absolute % 60;
  return `${sign}${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

/** H30 is localized because the API conflict message is not user-facing copy. */
export function queueErrorToastContent(
  err: unknown,
  t: Translate,
  fallbackTitle: string,
  busyTitle: string,
  busyDescription: string,
) {
  const message = apiErrorText(err, t, fallbackTitle);
  const isBusyTeam = apiErrorReason(err) === ERROR_REASONS.TEAM_MEMBER_BUSY;
  const title = isBusyTeam ? busyTitle : fallbackTitle;
  const description = isBusyTeam
    ? busyDescription
    : message === fallbackTitle
      ? undefined
      : message;

  return { message, title, description, isBusyTeam };
}
