import type { Translate } from "@/lib/i18n";

export function hoursSince(iso: string, t: Translate): string {
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  return h < 1 ? t("presenceLessThanHourAgo") : t("presenceHoursAgo", { hours: Math.round(h) });
}

export type QueryLoadError = { title: string; cause: unknown; onRetry: () => Promise<unknown> };

export function queryLoadError(
  cause: unknown,
  title: string,
  onRetry: () => Promise<unknown>,
): QueryLoadError | undefined {
  return cause ? { title, cause, onRetry } : undefined;
}
