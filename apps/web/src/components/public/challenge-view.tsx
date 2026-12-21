"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import Link from "next/link";
import { CompanyMark } from "@/components/common/company-mark";
import { PageHeader } from "@/components/common/page-header";
import { PageSection } from "@/components/common/page-section";
import { KeyFacts } from "@/components/common/record-layout";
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

/**
 * T2 header of a challenge (docs/ui-standard.md §1; H45, H48): the company's
 * 40 px logo, the title, and the company as the key fact.
 */
export function ChallengeRecordHeader({
  title,
  enterprise,
  href = null,
  context,
  headingLevel = 1,
  primaryAction,
}: {
  title: string;
  enterprise: Pick<PublicChallenge["enterprise"], "name" | "logoUrl" | "logoNegativeUrl">;
  href?: string | null;
  context?: React.ReactNode;
  headingLevel?: 1 | 2;
  primaryAction?: React.ReactNode;
}) {
  return (
    <PageHeader
      context={context}
      headingLevel={headingLevel}
      reserveNavigation={headingLevel === 1}
      leading={
        <CompanyMark
          name={enterprise.name}
          logoUrl={enterprise.logoUrl}
          logoNegativeUrl={enterprise.logoNegativeUrl}
        />
      }
      title={title}
      meta={
        <KeyFacts>
          {href ? (
            <Link key="company" href={href} className="hover:text-foreground hover:underline">
              {enterprise.name}
            </Link>
          ) : (
            <span key="company">{enterprise.name}</span>
          )}
        </KeyFacts>
      }
      primaryAction={primaryAction}
    />
  );
}

/** Description, criteria and prizes as the record's main column (H45). */
export function ChallengeContent({
  description,
  criteria,
  prizes,
}: {
  description: string;
  criteria: string;
  /** Shown as a section where the record has no properties panel to hold them. */
  prizes?: ChallengePrize[];
}) {
  const { t } = useLocale();
  return (
    <>
      {description && (
        <PageSection prominent title={t("descriptionLabel")}>
          <Lines text={description} />
        </PageSection>
      )}
      {criteria && (
        <PageSection prominent title={t("judgingCriteriaTitle")}>
          <Lines text={criteria} />
        </PageSection>
      )}
      {prizes && prizes.length > 0 && (
        <PageSection prominent title={t("prizesLabel")}>
          <PrizeList prizes={prizes} />
        </PageSection>
      )}
    </>
  );
}

/** The prizes, linked to their pages when they have one; `compact` inside a `PropertyList`. */
export function PrizeList({
  prizes,
  compact = false,
}: {
  prizes: ChallengePrize[];
  compact?: boolean;
}) {
  return (
    <ul className={compact ? "min-w-0 flex-1 space-y-1" : "divide-y divide-border/60"}>
      {prizes.map((prize) => (
        <li
          key={prize.name}
          className={compact ? "min-w-0" : "flex min-h-10 items-center py-2 text-sm"}
        >
          {prize.link ? (
            <a
              href={prize.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-(--space-related) wrap-anywhere hover:underline"
            >
              {prize.name}
              <ArrowSquareOutIcon aria-hidden="true" className="size-3.5 shrink-0" />
            </a>
          ) : (
            <span className="wrap-anywhere">{prize.name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Paragraphs split on blank lines; runs of "- " lines become a bulleted list. */
function Lines({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/).map((block) => block.split("\n").filter(Boolean));
  const textClass = "text-sm leading-relaxed";
  return (
    <div className="space-y-4">
      {blocks.map((lines) => {
        const key = lines.join("|");
        const bullets = lines.every((line) => /^\s*[-•]\s+/.test(line));
        return bullets ? (
          <ul
            key={key}
            className={`list-disc space-y-(--space-related) pl-5 text-pretty ${textClass}`}
          >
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
