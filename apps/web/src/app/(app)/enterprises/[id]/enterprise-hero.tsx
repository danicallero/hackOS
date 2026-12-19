"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { CameraIcon } from "@phosphor-icons/react/dist/csr/Camera";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { CompanyLogoTile } from "@/components/common/company-mark";
import { HeroBleed } from "@/components/common/hero-bleed";
import { PageTitle } from "@/components/common/page-title";
import { Button } from "@/components/ui/button";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { isScheduled, textForDisplay } from "@/lib/challenges";
import { companyAmbient } from "@/lib/company";
import { formatEventDate } from "@/lib/datetime";
import { socialLinkText } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import type { Enterprise } from "../shared";
import type { EnterpriseDialogKind } from "./enterprise-dialogs";

/** The company as it presents itself, over its logo's wash, with what is missing (H43, H44, H73). */
export function EnterpriseHero({
  enterprise,
  canManage,
  onEdit,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  onEdit: (kind: EnterpriseDialogKind) => void;
}) {
  const { t, language } = useLocale();
  const ownCompanyId = useOwnCompanyId();
  const [expanded, setExpanded] = useState(false);
  const logo = { logoUrl: enterprise.logo_url, logoNegativeUrl: enterprise.logo_negative_url };
  const description = textForDisplay(
    enterprise.description_i18n ?? enterprise.description ?? "",
    language,
  );
  const scheduled = enterprise.visibility === "hidden" && isScheduled(enterprise.available_from);
  const Eye = enterprise.visibility === "visible" ? EyeIcon : EyeSlashIcon;
  const publication = (
    <>
      <Eye aria-hidden="true" className="size-4" />
      {scheduled ? (
        <>
          {t("dataStatusScheduled")}
          <time dateTime={enterprise.available_from ?? undefined} className="tabular-nums">
            {formatEventDate(enterprise.available_from, language, "dayMonthTime")}
          </time>
        </>
      ) : (
        t(
          enterprise.visibility === "visible"
            ? "visibleLabel"
            : // H45: the organisation reveals sponsors; a representative reads why theirs is hidden.
              canManage
              ? "hiddenOption"
              : "hiddenUntilReveal",
        )
      )}
    </>
  );
  const missing = [
    !enterprise.logo_url && { kind: "logo" as const, label: t("uploadLogo") },
    !description && { kind: "details" as const, label: t("addDescriptionAction") },
    !enterprise.website && { kind: "details" as const, label: t("addWebsiteAction") },
  ].filter((item) => item !== false);

  return (
    <HeroBleed
      color={null}
      ambient={companyAmbient(logo)}
      className="pb-4"
      contentClassName="max-w-(--page-width-content) space-y-4"
    >
      {ownCompanyId !== enterprise.id && <BackLink href="/enterprises" label={t("enterprises")} />}
      <header className="flex flex-wrap items-start gap-x-6 gap-y-4 pt-4">
        <PageTitle title={enterprise.name} />
        <button
          type="button"
          onClick={() => onEdit("logo")}
          aria-label={t("uploadLogo")}
          title={t("uploadLogo")}
          className="button-interaction relative shrink-0 rounded-surface"
        >
          <CompanyLogoTile name={enterprise.name} {...logo} className="size-24 sm:size-32" />
          <span className="bg-background absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full border">
            <CameraIcon aria-hidden="true" className="size-4" />
          </span>
        </button>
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
            {canManage && enterprise.priority != null && (
              <span>
                {t("priorityLabel")} {enterprise.priority}
              </span>
            )}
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
          {description && (
            <div>
              <p
                className={
                  expanded
                    ? "max-w-prose whitespace-pre-line wrap-anywhere"
                    : "line-clamp-3 max-w-prose wrap-anywhere"
                }
              >
                {description}
              </p>
              {description.length > 240 && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((value) => !value)}
                >
                  {t(expanded ? "showLess" : "more")}
                </Button>
              )}
            </div>
          )}
          {missing.length > 0 && (
            <div className="flex flex-wrap gap-x-4">
              {missing.map((item) => (
                <Button
                  key={item.label}
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => onEdit(item.kind)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <Button type="button" variant="ghost" onClick={() => onEdit("publication")}>
              {publication}
            </Button>
          ) : (
            <span className="inline-flex items-center gap-2 text-sm">{publication}</span>
          )}
          <Button type="button" variant="outline" onClick={() => onEdit("details")}>
            <PencilSimpleIcon aria-hidden="true" className="size-4" />
            {t("edit")}
          </Button>
        </div>
      </header>
    </HeroBleed>
  );
}
