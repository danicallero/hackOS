"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { CompanyMark } from "@/components/common/company-mark";
import { PageHeader } from "@/components/common/page-header";
import { KeyFacts } from "@/components/common/record-layout";
import { socialLinkText } from "@/lib/directory";

/**
 * One header for a company, read by attendees (`/companies/[id]`) or managed
 * by staff and its representatives (`/enterprises/[id]`): the larger logo,
 * the name, one state and the key facts (H44, H73).
 */
export function CompanyRecordHeader({
  company,
  context,
  logo,
  state,
  facts = [],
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
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  return (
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
      state={state}
      meta={
        <KeyFacts>
          {facts}
          {company.website && (
            <a
              key="website"
              href={company.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-1 hover:text-foreground hover:underline"
            >
              {socialLinkText(company.website)}
              <ArrowSquareOutIcon aria-hidden="true" />
            </a>
          )}
        </KeyFacts>
      }
      primaryAction={primaryAction}
      secondaryActions={secondaryActions}
    />
  );
}
