"use client";

import { CameraIcon } from "@phosphor-icons/react/dist/csr/Camera";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { CompanyMark } from "@/components/common/company-mark";
import { PlainButton } from "@/components/common/plain-button";
import { StatusBadge } from "@/components/common/status-badge";
import { CompanyRecordHeader } from "@/components/sponsors/company-record-header";
import { Button } from "@/components/ui/button";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { isScheduled, textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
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
  headingLevel = 1,
  backHref,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  onEdit: (kind: EnterpriseDialogKind) => void;
  headingLevel?: 1 | 2;
  backHref?: string;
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
    <CompanyRecordHeader
      company={{
        name: enterprise.name,
        logoUrl: enterprise.logo_url,
        logoNegativeUrl: enterprise.logo_negative_url,
        website: enterprise.website,
      }}
      context={
        backHref ? (
          <BackLink href={backHref} label={t("enterprises")} />
        ) : ownCompanyId !== enterprise.id ? (
          <BackLink href="/enterprises" label={t("enterprises")} />
        ) : undefined
      }
      headingLevel={headingLevel}
      logo={
        <PlainButton
          type="button"
          onClick={() => onEdit("logo")}
          aria-label={t("uploadLogo")}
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
      state={
        canManage && (
          <PlainButton
            type="button"
            className="button-interaction rounded-control"
            onClick={() => onEdit("publication")}
          >
            {state}
          </PlainButton>
        )
      }
      facts={[
        canManage && (
          <span key="kind">
            {t(
              enterprise.kind === "collaborator"
                ? "enterpriseKindCollaborator"
                : "enterpriseKindSponsor",
            )}
          </span>
        ),
        canManage && enterprise.priority != null && (
          <span key="priority">
            {t("priorityLabel")} {enterprise.priority}
          </span>
        ),
      ]}
      primaryAction={
        <Button type="button" variant="outline" onClick={() => onEdit("details")}>
          <PencilSimpleIcon aria-hidden="true" />
          {t("edit")}
        </Button>
      }
    />
  );
}

/** What the company says about itself, and the links to fill what is missing (H44, H73). */
export function EnterpriseAbout({
  enterprise,
  onEdit,
}: {
  enterprise: Enterprise;
  onEdit: (kind: EnterpriseDialogKind) => void;
}) {
  const { t, language } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const description = textForDisplay(
    enterprise.description_i18n ?? enterprise.description ?? "",
    language,
  );
  const missing = [
    !enterprise.logo_url && { kind: "logo" as const, label: t("uploadLogo") },
    !description && { kind: "details" as const, label: t("addDescriptionAction") },
    !enterprise.website && { kind: "details" as const, label: t("addWebsiteAction") },
  ].filter((item) => item !== false);
  if (!description && missing.length === 0) return null;
  return (
    <div className="max-w-[760px] space-y-1">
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
      {missing.length > 0 && (
        <div className="flex flex-wrap gap-x-4">
          {missing.map((item) => (
            <Button key={item.label} type="button" variant="link" onClick={() => onEdit(item.kind)}>
              {item.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
