"use client";

import { CameraIcon } from "@phosphor-icons/react/dist/csr/Camera";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { CompanyMark } from "@/components/common/company-mark";
import { PageSection } from "@/components/common/page-section";
import { PlainButton } from "@/components/common/plain-button";
import { StatusBadge } from "@/components/common/status-badge";
import { CompanyRecordHeader } from "@/components/sponsors/company-record-header";
import { Button } from "@/components/ui/button";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { isScheduled, textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { initials } from "@/lib/initials";
import type { Enterprise } from "../shared";
import type { EnterpriseDialogKind } from "./enterprise-dialogs";

/**
 * The company record's header, the same anatomy attendees see on its page
 * (H43, H44, H73): logo (a control that replaces it), name, publication state
 * and key facts. Publication is staff's to set, so representatives don't see
 * it (H45). A representative's only company has no way back.
 */
export function EnterpriseHeader({
  enterprise,
  canManage,
  onEdit,
  about,
  headingLevel = 1,
  backHref,
  backLabel,
  embedded = false,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  onEdit: (kind: EnterpriseDialogKind) => void;
  about?: React.ReactNode;
  headingLevel?: 1 | 2;
  backHref?: string;
  backLabel?: string;
  embedded?: boolean;
}) {
  const { t, language } = useLocale();
  const ownCompanyId = useOwnCompanyId();
  const scheduled = enterprise.visibility === "hidden" && isScheduled(enterprise.available_from);
  const publication = scheduled
    ? `${t("dataStatusScheduled")} ${formatEventDate(enterprise.available_from, language, "dayMonthTime")}`
    : t(enterprise.visibility === "visible" ? "visibleLabel" : "hiddenOption");
  const state = (
    <StatusBadge tone={enterprise.visibility === "visible" ? "success" : "neutral"}>
      {publication}
    </StatusBadge>
  );
  return (
    <div className="grid items-start gap-x-(--page-section-gap) lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <CompanyRecordHeader
        company={{
          name: enterprise.name,
          logoUrl: enterprise.logo_url,
          logoNegativeUrl: enterprise.logo_negative_url,
          website: enterprise.website,
        }}
        context={
          backHref ? (
            <BackLink href={backHref} label={backLabel ?? t("enterprises")} useOrigin={!embedded} />
          ) : !embedded && ownCompanyId !== enterprise.id ? (
            <BackLink href="/enterprises" label={t("enterprises")} />
          ) : undefined
        }
        about={about}
        headingLevel={headingLevel}
        logo={
          <PlainButton
            type="button"
            onClick={() => onEdit("logo")}
            aria-label={`${t("uploadLogo")}: ${initials(enterprise.name)}`}
            title={t("uploadLogo")}
            className="button-interaction group relative block rounded-surface"
          >
            <CompanyMark
              name={enterprise.name}
              logoUrl={enterprise.logo_url}
              logoNegativeUrl={enterprise.logo_negative_url}
              size="large"
            />
            <span className="bg-background absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full border">
              <CameraIcon aria-hidden="true" className="size-3" />
            </span>
          </PlainButton>
        }
        state={canManage && state}
        primaryAction={
          <Button type="button" variant="outline" onClick={() => onEdit("details")}>
            <PencilSimpleIcon aria-hidden="true" />
            {t("edit")}
          </Button>
        }
      />
    </div>
  );
}

/** What the company says about itself, and the links to fill what is missing (H44, H73). */
export function EnterpriseAbout({ enterprise }: { enterprise: Enterprise }) {
  const { t, language } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const description = textForDisplay(
    enterprise.description_i18n ?? enterprise.description ?? "",
    language,
  );
  if (!description) return null;
  return (
    <PageSection prominent title={t("descriptionLabel")}>
      {description && (
        <>
          <p
            className={
              expanded
                ? "max-w-prose whitespace-pre-line wrap-anywhere text-pretty"
                : "line-clamp-3 max-w-prose wrap-anywhere text-pretty"
            }
          >
            {description}
          </p>
          {description.length > 240 && (
            <Button
              type="button"
              variant="link"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {t(expanded ? "showLess" : "more")}
            </Button>
          )}
        </>
      )}
    </PageSection>
  );
}
