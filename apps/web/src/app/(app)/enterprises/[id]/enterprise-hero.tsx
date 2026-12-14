"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import Link from "next/link";
import { BackLink } from "@/components/common/back-link";
import { CompanyLogoTile } from "@/components/common/company-mark";
import { HeroBleed } from "@/components/common/hero-bleed";
import { PageTitle } from "@/components/common/page-title";
import { Button } from "@/components/ui/button";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { companyAmbient } from "@/lib/company";
import { socialLinkText } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import type { Enterprise } from "../shared";

/** Company identity over its logo's wash, above the record's tabs (H43, H44, H73). */
export function EnterpriseHero({
  enterprise,
  canManage,
}: {
  enterprise: Enterprise;
  canManage: boolean;
}) {
  const { t } = useLocale();
  const ownCompanyId = useOwnCompanyId();
  const logo = { logoUrl: enterprise.logo_url, logoNegativeUrl: enterprise.logo_negative_url };

  return (
    <HeroBleed
      color={null}
      ambient={companyAmbient(logo)}
      className="pb-4"
      contentClassName="max-w-(--page-width-content) space-y-4"
    >
      {ownCompanyId !== enterprise.id && <BackLink href="/enterprises" label={t("enterprises")} />}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4 pt-4">
        <PageTitle title={enterprise.name} />
        <CompanyLogoTile name={enterprise.name} {...logo} className="size-24 sm:size-32" />
        <div className="min-w-0 flex-1 basis-56 space-y-2">
          <h1 className="font-display text-3xl leading-tight text-balance wrap-anywhere sm:text-5xl">
            {enterprise.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span>
              {t(
                enterprise.kind === "collaborator"
                  ? "enterpriseKindCollaborator"
                  : "enterpriseKindSponsor",
              )}
            </span>
            {enterprise.website && (
              <a
                href={enterprise.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1 wrap-anywhere hover:underline"
              >
                {socialLinkText(enterprise.website)}
                <ArrowSquareOutIcon aria-hidden="true" className="size-4 shrink-0" />
              </a>
            )}
          </div>
        </div>
        {canManage && (
          <Button asChild variant="outline">
            <Link href="/users/invites">
              <EnvelopeSimpleIcon aria-hidden="true" className="size-4" />
              {t("invitationManagement")}
            </Link>
          </Button>
        )}
      </header>
    </HeroBleed>
  );
}
