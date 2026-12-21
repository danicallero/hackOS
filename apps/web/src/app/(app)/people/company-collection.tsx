"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { LockKeyIcon } from "@phosphor-icons/react/dist/csr/LockKey";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { StorefrontIcon } from "@phosphor-icons/react/dist/csr/Storefront";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SkeletonIdentity, SkeletonRegion, SkeletonTile } from "@/components/common/skeletons";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { DIARY_SPONSORS_KEY } from "@/lib/diary";
import { useLocale } from "@/lib/i18n";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";
import { type DiaryMark, FavouritesToggle, type SponsorCard } from "./diary-actions";

/** One company of `GET /api/me/diary/sponsors` (#935). */
export interface CollectionItem extends SponsorCard {
  entry: (DiaryMark & { createdAt: string }) | null;
}

export interface SponsorCollection {
  total: number;
  collected: number;
  items: CollectionItem[];
}

/** The ring and the collection's round marks share one size; the placeholder uses it too. */
const RING_SIZE = "size-20 sm:size-24";

function ProgressRing({ collected, total }: { collected: number; total: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const ratio = total === 0 ? 0 : collected / total;
  return (
    <div className="relative size-16 shrink-0" aria-hidden="true">
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="6" className="stroke-border" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className={cn(
            "transition-[stroke-dashoffset] duration-(--motion-base) ease-(--ease-out) motion-reduce:transition-none",
            ratio === 1 ? "stroke-success" : "stroke-primary",
          )}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        {ratio === 1 ? (
          <TrophyIcon weight="fill" className="text-success size-6" />
        ) : (
          <StorefrontIcon weight="duotone" className="text-primary size-6" />
        )}
      </span>
    </div>
  );
}

/** The round logo badge; locked stands are a muted, dashed silhouette. */
function CompanyBadge({ item }: { item: CollectionItem }) {
  const { t } = useLocale();
  const collected = item.entry !== null;
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-full",
        RING_SIZE,
        collected
          ? "bg-card shadow-floating ring-1 ring-border"
          : "bg-muted/40 border-2 border-dashed border-border",
      )}
    >
      <span
        className={cn(
          "flex size-full items-center justify-center overflow-hidden rounded-full p-4",
          !collected && "opacity-40 grayscale",
        )}
      >
        {item.logoUrl ? (
          <SponsorLogo
            logoUrl={item.logoUrl}
            logoNegativeUrl={item.logoNegativeUrl}
            alt=""
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span className="text-muted-foreground text-lg font-semibold">{initials(item.name)}</span>
        )}
      </span>
      {collected && item.entry?.starred && (
        <span className="bg-background absolute -top-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full shadow-floating ring-1 ring-border">
          <StarIcon
            weight="fill"
            className="text-warning size-3.5"
            aria-label={t("diaryFavourite")}
          />
        </span>
      )}
      {!collected && (
        <span className="bg-background absolute -right-0.5 -bottom-0.5 flex size-7 items-center justify-center rounded-full ring-1 ring-border">
          <LockKeyIcon
            className="text-muted-foreground size-3.5"
            aria-label={t("diaryNotCollected")}
          />
        </span>
      )}
    </span>
  );
}

/**
 * Companies (#935): the sponsor stands the attendee collects by scanning them,
 * as an album with progress. Kept apart from People: a stand is a sticker to
 * collect, not a contact.
 */
export function CompanyCollection() {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const {
    data: collection,
    error,
    refetch,
  } = useLiveQuery(
    (signal) => api.get<SponsorCollection>("/api/me/diary/sponsors", { signal }),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: DIARY_SPONSORS_KEY },
  );
  const loadError = error ? apiErrorText(error, t, t("diaryCompaniesCouldNotLoad")) : null;

  if (loadError) {
    return <ContextualError message={loadError} onRetry={refetch} />;
  }
  if (!collection) {
    return (
      <SkeletonRegion>
        <SkeletonIdentity avatar={RING_SIZE} lines={2} />
        <div className="grid grid-cols-3 gap-x-3 gap-y-(--page-section-gap) sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => `skeleton-${index}`).map((key) => (
            <SkeletonTile key={key} avatar={RING_SIZE} />
          ))}
        </div>
      </SkeletonRegion>
    );
  }
  if (collection.total === 0) {
    return <EmptyState art="scanQr" title={t("diaryCollectionEmpty")} />;
  }

  const complete = collection.collected === collection.total;
  const visible = favouritesOnly
    ? collection.items.filter((item) => item.entry?.starred)
    : collection.items;

  return (
    <div className="space-y-(--page-section-gap)">
      <div className="flex items-center gap-4">
        <ProgressRing collected={collection.collected} total={collection.total} />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-2xl font-semibold tabular-nums">
            {t("diaryCollectionCount", {
              collected: collection.collected,
              total: collection.total,
            })}
          </p>
          <p className="text-muted-foreground text-sm text-pretty">
            {complete ? t("diaryCollectionComplete") : t("diaryCollectionHint")}
          </p>
        </div>
        {collection.collected > 0 && (
          <FavouritesToggle
            pressed={favouritesOnly}
            onPressedChange={setFavouritesOnly}
            compact={isMobile}
          />
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState art="star" title={t("diaryNoFavourites")} />
      ) : (
        <ul className="grid grid-cols-3 gap-x-2 gap-y-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6">
          {visible.map((item) => (
            <li key={item.enterpriseId}>
              <Link
                href={`/companies/${item.enterpriseId}`}
                aria-label={item.entry ? item.name : `${item.name}: ${t("diaryNotCollected")}`}
                className="button-interaction hover:bg-muted/60 focus-visible:ring-ring flex w-full flex-col items-center gap-2 rounded-surface px-1 py-3 outline-none transition-colors focus-visible:ring-2 active:bg-muted"
              >
                <CompanyBadge item={item} />
                <span
                  className={cn(
                    "line-clamp-2 text-center text-sm wrap-anywhere",
                    item.entry ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {item.name}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
