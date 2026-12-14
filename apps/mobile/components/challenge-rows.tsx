import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/company-logo";
import { PageRow } from "@/components/page-section";
import { useColorScheme } from "@/components/useColorScheme";
import { useLocale } from "@/lib/i18n";
import { type ChallengeDetail, fetchChallengeCatalogue } from "@/lib/projects";
import { MIN_TARGET, space } from "@/theme";

/** H45: a challenge as a row, under the logo of the company that sets it. */
export function ChallengeRow({
  name,
  company,
  subtitle = company?.name,
  compact = false,
  onPress,
}: {
  name: string;
  company?: { name: string; logoUrl: string | null } | null;
  subtitle?: string | null;
  compact?: boolean;
  onPress: () => void;
}) {
  const dark = useColorScheme() === "dark";
  return (
    <PageRow
      role="link"
      compact={compact}
      title={name}
      subtitle={compact ? null : subtitle}
      onPress={onPress}
      leading={
        company ? (
          <Logo
            profile={company}
            dark={dark}
            muted={false}
            size={compact ? space.xxl : MIN_TARGET}
          />
        ) : undefined
      }
    />
  );
}

/** The company behind each of these challenges, from the public catalogue (H45). */
export function useChallengeCompanies(ids: number[]) {
  const { language } = useLocale();
  const [companies, setCompanies] = useState<ReadonlyMap<number, ChallengeDetail["company"]>>(
    new Map(),
  );
  const [error, setError] = useState<Error | null>(null);
  const wanted = ids.join();
  const reload = useCallback(() => {
    if (!wanted) return;
    const read = async () => {
      const catalogue = await fetchChallengeCatalogue(language);
      setCompanies(new Map(catalogue.map((item) => [item.id, item.company])));
      setError(null);
    };
    void read().catch((cause) =>
      setError(cause instanceof Error ? cause : new Error(String(cause))),
    );
  }, [wanted, language]);
  useEffect(reload, [reload]);
  return { companies, error, reload };
}
