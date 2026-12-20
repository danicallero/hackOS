"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import Link from "next/link";
import { useState } from "react";
import type { Column } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { PublicationCell } from "@/components/common/publication-status";
import type { RowAction } from "@/components/common/row-actions";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { type Translate, useLocale } from "@/lib/i18n";
import { initials } from "@/lib/initials";
import { type Enterprise, websiteLabel } from "./shared";

/** The website column leaves below 64 rem, so the rest fits without scrolling. */
export const ENTERPRISE_TABLE_CLASS = "min-w-[40rem]";

const kindLabel = (t: Translate, kind: string) =>
  kind === "sponsor" ? t("enterpriseKindSponsor") : t("enterpriseKindCollaborator");

export const enterpriseHref = (enterprise: Enterprise) => `/enterprises/${enterprise.id}`;

function EnterpriseAvatar({ enterprise }: { enterprise: Enterprise }) {
  const [broken, setBroken] = useState(false);
  return (
    <Avatar size="sm">
      {enterprise.logo_url && !broken ? (
        <SponsorLogo
          logoUrl={enterprise.logo_url}
          logoNegativeUrl={enterprise.logo_negative_url}
          alt=""
          className="size-full object-contain"
          onError={() => setBroken(true)}
        />
      ) : (
        <AvatarFallback aria-hidden="true" className="bg-secondary">
          {initials(enterprise.name)}
        </AvatarFallback>
      )}
    </Avatar>
  );
}

/** docs/ui-standard.md §3: read-only cells; a field is changed in the company's record. */
export function buildEnterpriseColumns(t: Translate): Column<Enterprise>[] {
  return [
    {
      id: "name",
      header: t("roomEnterpriseColumn"),
      sortValue: (e) => e.name.toLowerCase(),
      className: "font-medium",
      cell: (e) => (
        <div className="flex min-w-0 items-center gap-3">
          <EnterpriseAvatar enterprise={e} />
          <span className="min-w-0 truncate">{e.name}</span>
        </div>
      ),
    },
    {
      id: "website",
      width: "w-[24%]",
      header: t("colWebsite"),
      sortValue: (e) => websiteLabel(e.website).toLowerCase(),
      className: "text-muted-foreground @max-5xl:hidden",
      headerClassName: "@max-5xl:hidden",
      cell: (e) => <span className="block truncate">{websiteLabel(e.website)}</span>,
    },
    {
      id: "kind",
      width: "w-36",
      header: t("enterpriseKindLabel"),
      sortValue: (e) => e.kind,
      attribute: (e) => e.kind,
      cell: (e) => kindLabel(t, e.kind),
    },
    {
      id: "visibility",
      width: "w-52",
      header: t("colVisibility"),
      // Visible first, then scheduled by date, then hidden.
      sortValue: (e) => (e.visibility === "visible" ? "0" : `1${e.available_from ?? "~"}`),
      cell: (e) => <PublicationCell visibility={e.visibility} availableFrom={e.available_from} />,
    },
    {
      id: "priority",
      width: "w-24",
      header: t("priorityLabel"),
      align: "right",
      sortValue: (e) => e.priority ?? Number.POSITIVE_INFINITY,
      className: "tabular-nums",
      cell: (e) => e.priority,
    },
  ];
}

type SetVisibility = (enterprise: Enterprise, visible: boolean) => void;

function menuActions(
  enterprise: Enterprise,
  t: Translate,
  onVisibility: SetVisibility,
): RowAction[] {
  const visible = enterprise.visibility === "visible";
  return [
    {
      id: "visibility",
      label: t(visible ? "hide" : "makeVisible"),
      icon: visible ? <EyeSlashIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />,
      onSelect: () => onVisibility(enterprise, !visible),
    },
    ...(enterprise.website
      ? [
          {
            id: "website",
            label: t("openWebsite"),
            icon: <ArrowSquareOutIcon aria-hidden="true" />,
            href: enterprise.website,
          },
        ]
      : []),
  ];
}

export function enterpriseRowActions(
  enterprise: Enterprise,
  t: Translate,
  onVisibility: SetVisibility,
): RowAction[] {
  return menuActions(enterprise, t, onVisibility);
}

export function EnterpriseMobileRow({
  enterprise,
  showPriority = true,
  dragHandle,
  onVisibility,
}: {
  enterprise: Enterprise;
  showPriority?: boolean;
  dragHandle?: React.ReactNode;
  onVisibility: SetVisibility;
}) {
  const { t } = useLocale();
  return (
    <MobileRow
      leading={<EnterpriseAvatar enterprise={enterprise} />}
      title={
        <Link
          href={enterpriseHref(enterprise)}
          className="focus-visible:ring-ring block truncate rounded-control outline-none hover:underline focus-visible:ring-2"
        >
          {enterprise.name}
        </Link>
      }
      name={enterprise.name}
      actions={menuActions(enterprise, t, onVisibility)}
      trailing={dragHandle}
    >
      <span>{kindLabel(t, enterprise.kind)}</span>
      {showPriority && enterprise.priority !== null && (
        <span>{t("priorityGroupLabel", { priority: enterprise.priority })}</span>
      )}
      <PublicationCell
        visibility={enterprise.visibility}
        availableFrom={enterprise.available_from}
      />
    </MobileRow>
  );
}
