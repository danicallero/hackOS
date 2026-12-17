"use client";

import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";
import { FRESHNESS_LABEL_KEYS, type FreshnessKind } from "./model";

/** Says when a figure is not live or exact; live figures carry no badge. */
export function Freshness({ kind }: { kind: FreshnessKind }) {
  const { t } = useLocale();
  if (kind === "actual") return null;
  const tone = kind === "estimated" ? "info" : kind === "incomplete" ? "danger" : "warning";
  return <StatusBadge tone={tone}>{t(FRESHNESS_LABEL_KEYS[kind])}</StatusBadge>;
}
