"use client";

import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { CompanyMark } from "@/components/common/company-mark";
import { surfaceVariants } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { prizeNames } from "./challenge-view";
import { displayText, type PublicChallenge } from "./public-types";

/** H45, H47 */
export function ChallengeCard({ challenge }: { challenge: PublicChallenge }) {
  const { t, language } = useLocale();
  const title = displayText(challenge.title, language);
  const prizes = prizeNames(challenge.prizes);
  return (
    <Link
      href={`/challenge/${challenge.id}`}
      className={cn(
        surfaceVariants({ padding: "compact" }),
        "button-interaction group flex h-full flex-col gap-3 transition-colors hover:bg-row-hover focus-outline",
      )}
    >
      <span className="flex items-center gap-3">
        <CompanyMark
          name={challenge.enterprise.name}
          logoUrl={challenge.enterprise.logoUrl}
          logoNegativeUrl={challenge.enterprise.logoNegativeUrl}
          className="p-1.5 ring-1 ring-border/60"
        />
        <span className="min-w-0 truncate text-sm text-muted-foreground">
          {challenge.enterprise.name}
        </span>
      </span>
      <span className="space-y-1">
        <span className="type-section-title block text-balance">{title}</span>
        <span className="line-clamp-3 block text-sm text-muted-foreground text-pretty">
          {displayText(challenge.description, language)}
        </span>
      </span>
      {prizes.length > 0 && (
        <span className="mt-auto flex items-start gap-(--space-related) pt-1 type-label text-primary">
          <TrophyIcon aria-hidden="true" weight="fill" className="size-4 shrink-0" />
          <span className="line-clamp-2 min-w-0 wrap-anywhere">
            <span className="sr-only">{t("prizesLabel")}: </span>
            {prizes.join(", ")}
          </span>
        </span>
      )}
    </Link>
  );
}
