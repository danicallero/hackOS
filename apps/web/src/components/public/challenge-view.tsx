"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import Link from "next/link";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { ProjectAsideBlock } from "@/components/projects/project-aside-block";
import { useLocale } from "@/lib/i18n";
import { initials } from "@/lib/initials";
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
        {enterprise.logoUrl ? (
          <SponsorLogo
            logoUrl={enterprise.logoUrl}
            logoNegativeUrl={enterprise.logoNegativeUrl}
            alt=""
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span
            aria-hidden="true"
            className="text-sm font-semibold text-black dark:text-foreground"
          >
            {initials(enterprise.name)}
          </span>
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
  // The same two columns as a project record (H18).
  return (
    <div className="grid w-full items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-8">
        <section className="space-y-3">
          <h2 className="type-meta font-medium text-muted-foreground">{t("descriptionLabel")}</h2>
          <Lines text={description} large />
        </section>
        {criteria && (
          <section className="space-y-3 border-t border-border/60 pt-5">
            <h2 className="type-meta font-medium text-muted-foreground">
              {t("judgingCriteriaTitle")}
            </h2>
            <Lines text={criteria} />
          </section>
        )}
      </div>
      <aside className="min-w-0 space-y-8 lg:sticky lg:top-6">
        {winners}
        {prizes.length > 0 && (
          <ProjectAsideBlock title={t("prizesLabel")}>
            <ul className="divide-y divide-border/60">
              {prizes.map((prize) => (
                <li key={prize.name} className="py-2">
                  {prize.link ? (
                    <a
                      href={prize.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="row-link flex min-h-10 items-center gap-3 py-2 font-medium"
                    >
                      <span className="min-w-0 flex-1 wrap-anywhere">{prize.name}</span>
                      <ArrowSquareOutIcon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    </a>
                  ) : (
                    <span className="flex min-h-10 items-center py-2 font-medium wrap-anywhere">
                      {prize.name}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </ProjectAsideBlock>
        )}
      </aside>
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
