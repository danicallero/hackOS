"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { CompanyMark } from "@/components/common/company-mark";
import { PageHeader } from "@/components/common/page-header";
import { KeyFacts } from "@/components/common/record-layout";
import { socialLinkText } from "@/lib/directory";

/**
 * One header for a company, read by attendees (`/companies/[id]`) or managed
 * by staff and its representatives (`/enterprises/[id]`): the logo, name,
 * website, company facts and description stay together (H44, H73).
 */
export function CompanyRecordHeader({
  company,
  context,
  logo,
  state,
  facts = [],
  about,
  primaryAction,
  secondaryActions,
  headingLevel = 1,
}: {
  company: {
    name: string;
    logoUrl: string | null;
    logoNegativeUrl?: string | null;
    website: string | null;
  };
  context?: React.ReactNode;
  /** Replaces the plain logo, for a control that edits that same image. */
  logo?: React.ReactNode;
  state?: React.ReactNode;
  /** Facts ahead of the website, each with a key. */
  facts?: React.ReactNode[];
  /** Company description and any editing actions that belong with it. */
  about?: React.ReactNode;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  const keyFacts = <KeyFacts>{facts}</KeyFacts>;
  const hasFacts = facts.some(Boolean);
  const hasMetadata = hasFacts;

  return (
    <div className="space-y-4">
      <PageHeader
        context={context}
        leading={
          logo ?? (
            <CompanyMark
              name={company.name}
              logoUrl={company.logoUrl}
              logoNegativeUrl={company.logoNegativeUrl}
              size="large"
            />
          )
        }
        title={company.name}
        headingLevel={headingLevel}
        reserveNavigation={headingLevel === 1}
        state={
          (company.website || state) && (
            <div className="flex min-w-0 flex-col items-start gap-1 text-sm">
              {company.website && (
                <a
                  href={company.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-w-0 max-w-full items-center gap-1 hover:text-foreground hover:underline"
                >
                  <span className="truncate">{socialLinkText(company.website)}</span>
                  <ArrowSquareOutIcon aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              )}
              {state}
            </div>
          )
        }
        primaryAction={primaryAction}
        secondaryActions={secondaryActions}
      />
      {(hasMetadata || about) && (
        <div className="max-w-3xl space-y-3">
          {hasMetadata && keyFacts}
          {about && <div className="min-w-0">{about}</div>}
        </div>
      )}
    </div>
  );
}
