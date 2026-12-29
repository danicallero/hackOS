"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { LinkButton } from "@/components/ui/link-button";
import { campaignRenderErrorText, companyLogoProblems } from "@/lib/campaign-render-error";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";

/** #2207: which logos stop the piece, with the way to them for who can put them right. */
export function CompanyLogoError({ error }: { error: unknown }) {
  const { t } = useLocale();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const [first, ...others] = companyLogoProblems(error);
  return (
    <>
      <p>{campaignRenderErrorText(error, t, "")}</p>
      {canManage && first && (
        <LinkButton
          href={others.length > 0 ? "/enterprises" : `/enterprises/${first.id}`}
          newTab
          variant="link"
        >
          {t("campaignOpenCompanies")}
        </LinkButton>
      )}
    </>
  );
}
