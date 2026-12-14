"use client";

import { useEffect, useState } from "react";
import { CompanyMark } from "@/components/common/company-mark";
import { PageRow } from "@/components/common/page-section";
import type { PublicChallenge } from "@/components/public/public-types";
import { getPublicChallenges } from "@/lib/public-content";

type Company = { name: string; logoUrl: string | null; logoNegativeUrl?: string | null };

/** H45: a challenge as a row, under the logo of the company that sets it. */
export function ChallengeRow({
  id,
  title,
  company,
  subtitle = company?.name,
  compact = false,
}: {
  id: number;
  title: string;
  company?: Company | null;
  subtitle?: string | null;
  compact?: boolean;
}) {
  return (
    <PageRow
      href={`/challenge/${id}`}
      compact={compact}
      title={title}
      subtitle={compact ? null : subtitle}
      leading={company ? <CompanyMark {...company} compact={compact} /> : undefined}
    />
  );
}

/** The public challenge catalogue by id (H45): localized titles and the company behind each. */
export function useChallengeCatalogue() {
  const [catalogue, setCatalogue] = useState<ReadonlyMap<number, PublicChallenge>>(new Map());
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is the retry trigger.
  useEffect(() => {
    let cancelled = false;
    getPublicChallenges<PublicChallenge>().then(
      ({ items }) => {
        if (cancelled) return;
        setCatalogue(new Map(items.map((item) => [item.id, item])));
        setError(null);
      },
      (cause) => {
        if (!cancelled) setError(cause);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  return { catalogue, error, reload: () => setAttempt((current) => current + 1) };
}
