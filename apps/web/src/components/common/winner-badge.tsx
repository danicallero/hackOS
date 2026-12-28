"use client";

import { WINNER_GOLD, WINNER_MEDAL } from "@hackos/shared/winner-medal";
import { useId } from "react";
import { useLocale } from "@/lib/i18n";

/** The mark alone, beside a challenge whose name is already there. */
export function WinnerMedal({ className }: { className?: string }) {
  const id = useId();
  const { view, centre, face, edge, star } = WINNER_MEDAL;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${view} ${view}`} className={className}>
      <defs>
        <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={WINNER_GOLD.light} />
          <stop offset="0.5" stopColor={WINNER_GOLD.base} />
          <stop offset="1" stopColor={WINNER_GOLD.deep} />
        </linearGradient>
        <linearGradient id={`${id}-face`} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={WINNER_GOLD.light} />
          <stop offset="1" stopColor={WINNER_GOLD.base} />
        </linearGradient>
      </defs>
      <path d={edge} fill={`url(#${id}-rim)`} />
      <circle
        cx={centre}
        cy={centre}
        r={face}
        fill={`url(#${id}-face)`}
        stroke={WINNER_GOLD.deep}
        strokeOpacity={0.55}
        strokeWidth={2}
      />
      <path
        d={star}
        fill={WINNER_GOLD.ink}
        stroke={WINNER_GOLD.ink}
        strokeLinejoin="round"
        strokeWidth={4}
      />
    </svg>
  );
}

/** H60: one for each prize. They all look the same; only the challenge's private editor has places. */
export function WinnerBadge({ challenge }: { challenge: string }) {
  const { t } = useLocale();
  return (
    <span className="relative ml-1 inline-flex max-w-full rounded-frame bg-gold-surface py-1 pr-3 pl-8 type-label text-on-gold-surface">
      <WinnerMedal className="absolute top-1/2 -left-1 size-8 -translate-y-1/2" />
      <span className="min-w-0 wrap-anywhere text-pretty">
        {t("projectWinnerOf", { challenge })}
      </span>
    </span>
  );
}
