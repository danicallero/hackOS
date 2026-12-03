"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import Link from "next/link";
import { SectionCard } from "@/components/common/section-card";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import type { PublicChallenge } from "./public-types";

/** The published challenge (H45, H48), shared by the public page and the editor preview. */

export interface ChallengePrize {
  name: string;
  link?: string | null;
}

export function asPrizes(value: unknown): ChallengePrize[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (p): p is ChallengePrize =>
      typeof p === "object" && p !== null && typeof (p as ChallengePrize).name === "string",
  );
}

export function ChallengeHeading({
  title,
  enterprise,
  href = null,
}: {
  title: string;
  enterprise: Pick<PublicChallenge["enterprise"], "name" | "logoUrl" | "logoNegativeUrl">;
  href?: string | null;
}) {
  const company = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white p-1.5 shadow-sm dark:bg-card">
        {enterprise.logoUrl && (
          <SponsorLogo
            logoUrl={enterprise.logoUrl}
            logoNegativeUrl={enterprise.logoNegativeUrl}
            alt=""
            className="max-h-full max-w-full object-contain"
          />
        )}
      </span>
      <span className="text-sm font-medium">{enterprise.name}</span>
    </>
  );
  return (
    <header className="space-y-4 pt-4">
      <h2 className="font-display text-3xl leading-tight text-balance sm:text-5xl">{title}</h2>
      {href ? (
        <Link href={href} className="row-link flex w-fit items-center gap-3 py-1.5">
          {company}
        </Link>
      ) : (
        <div className="flex items-center gap-3">{company}</div>
      )}
    </header>
  );
}

export function ChallengeContent({
  description,
  criteria,
  prizes,
  winners,
}: {
  description: string;
  criteria: string;
  prizes: ChallengePrize[];
  /** Published winners, shown above the prizes. */
  winners?: React.ReactNode;
}) {
  const { t } = useLocale();
  const aside = Boolean(winners) || prizes.length > 0;
  return (
    <div
      className={
        aside
          ? "grid items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]"
          : "max-w-prose"
      }
    >
      <div className="space-y-8">
        <Lines text={description} large />
        {criteria && (
          <section className="space-y-3 border-t border-border/60 pt-5">
            <h2 className="type-meta font-medium text-muted-foreground">
              {t("judgingCriteriaTitle")}
            </h2>
            <Lines text={criteria} />
          </section>
        )}
      </div>
      {aside && (
        <div className="space-y-6">
          {winners}
          {prizes.length > 0 && (
            <SectionCard title={t("prizesLabel")}>
              <ul className="divide-y divide-border/60">
                {prizes.map((prize) => (
                  <li key={prize.name} className="py-3 first:pt-0 last:pb-0">
                    {prize.link ? (
                      <Button asChild variant="outline" size="sm">
                        <a href={prize.link} target="_blank" rel="noopener noreferrer">
                          {prize.name}
                          <ArrowSquareOutIcon aria-hidden="true" />
                        </a>
                      </Button>
                    ) : (
                      <span className="text-sm">{prize.name}</span>
                    )}
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
}

/** Paragraphs split on blank lines; runs of "- " lines become a bulleted list. */
function Lines({ text, large = false }: { text: string; large?: boolean }) {
  const blocks = text.split(/\n{2,}/).map((block) => block.split("\n").filter(Boolean));
  const textClass = large ? "text-base leading-relaxed" : "text-sm leading-relaxed";
  return (
    <div className="space-y-4">
      {blocks.map((lines) => {
        const key = lines.join("|");
        const bullets = lines.every((line) => /^\s*[-•]\s+/.test(line));
        return bullets ? (
          <ul key={key} className={`list-disc space-y-1.5 pl-5 text-pretty ${textClass}`}>
            {lines.map((line) => (
              <li key={line}>{line.replace(/^\s*[-•]\s+/, "")}</li>
            ))}
          </ul>
        ) : (
          <p key={key} className={`whitespace-pre-line text-pretty ${textClass}`}>
            {lines.join("\n")}
          </p>
        );
      })}
    </div>
  );
}
