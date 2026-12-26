"use client";

import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";

/** H60: every published prize looks the same; only the challenge's private editor has places. */
export function WinnerBadge({
  challenge,
  singleLine = false,
}: {
  challenge: string;
  singleLine?: boolean;
}) {
  const { t } = useLocale();
  return (
    <StatusBadge
      icon={<TrophyIcon aria-hidden="true" weight="fill" className="text-gold" />}
      className={cn(singleLine && "min-w-0")}
    >
      <span className={cn("wrap-anywhere", singleLine && "line-clamp-1")}>
        {t("projectWinner")}, {challenge}
      </span>
    </StatusBadge>
  );
}
