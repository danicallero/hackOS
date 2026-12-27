"use client";

import { CameraIcon } from "@phosphor-icons/react/dist/csr/Camera";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { BackLink } from "@/components/common/back-link";
import { CompanyMark } from "@/components/common/company-mark";
import { ExpandableText } from "@/components/common/expandable-text";
import { PageSection } from "@/components/common/page-section";
import { PlainButton } from "@/components/common/plain-button";
import { StatusBadge } from "@/components/common/status-badge";
import { CompanyRecordHeader } from "@/components/sponsors/company-record-header";
import { IconButton } from "@/components/ui/icon-button";
import { HoverHint } from "@/components/ui/tooltip";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { isScheduled, textForDisplay, visibilityTone } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { initials } from "@/lib/initials";
import type { EnterpriseDialogKind } from "./enterprise-dialogs";

/** H43, H44, H73: publication is staff's to set, so representatives don't see it (H45). */
export function EnterpriseHeader({
  enterprise,
  canManage,
  onEdit,
  about,
  properties,
  headingLevel = 1,
  backHref,
  backLabel,
  embedded = false,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  onEdit: (kind: EnterpriseDialogKind) => void;
  about?: React.ReactNode;
  /** Beside the name, and below it on a phone. */
  properties?: React.ReactNode;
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
    <StatusBadge tone={scheduled ? "warning" : visibilityTone(enterprise.visibility)}>
      {publication}
    </StatusBadge>
  );
  return (
    <div className="grid items-start gap-x-(--column-gap) lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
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
          <HoverHint text={t("uploadLogo")}>
            <PlainButton
              type="button"
              onClick={() => onEdit("logo")}
              aria-label={`${t("uploadLogo")}: ${initials(enterprise.name)}`}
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
          </HoverHint>
        }
        state={canManage && state}
      />
      {properties && <div className="min-w-0 max-lg:mt-4">{properties}</div>}
    </div>
  );
}

/** H44, H73 */
export function EnterpriseAbout({
  enterprise,
  onEdit,
}: {
  enterprise: Enterprise;
  onEdit: (kind: EnterpriseDialogKind) => void;
}) {
  const { t, language } = useLocale();
  const description = textForDisplay(
    enterprise.description_i18n ?? enterprise.description ?? "",
    language,
  );
  if (!description) return null;
  return (
    <PageSection
      prominent
      title={t("descriptionLabel")}
      action={
        <IconButton
          variant="ghost"
          label={t("editDescription")}
          onClick={() => onEdit("description")}
        >
          <PencilSimpleIcon aria-hidden="true" />
        </IconButton>
      }
    >
      <ExpandableText text={description} />
    </PageSection>
  );
}
