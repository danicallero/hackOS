"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Column } from "@/components/common/data-table";
import { InlineSelectCell, InlineTextCell } from "@/components/common/editable-cells";
import { EditableRowActions } from "@/components/common/editable-row-actions";
import { PublicationCell } from "@/components/common/publication-status";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { type Translate, useLocale } from "@/lib/i18n";
import { initials } from "@/lib/initials";
import { toast } from "@/lib/toast";
import { type Enterprise, priorityFromText, websiteFromLabel, websiteLabel } from "./shared";

export const ENTERPRISE_GRID = "enterprise";
/** The website column leaves below 64 rem, so the rest fits without scrolling. */
export const ENTERPRISE_TABLE_CLASS = "min-w-[48rem]";

export type EnterprisePatch = Partial<Pick<Enterprise, "website" | "kind" | "priority">>;

const KINDS = ["sponsor", "collaborator"] as const;

const kindLabel = (t: Translate, kind: string) =>
  kind === "sponsor" ? t("enterpriseKindSponsor") : t("enterpriseKindCollaborator");

const editHref = (enterprise: Enterprise) => `/enterprises/${enterprise.id}?tab=profile`;

function EnterpriseIdentity({ enterprise }: { enterprise: Enterprise }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar size="sm">
        {enterprise.logo_url ? (
          <SponsorLogo
            logoUrl={enterprise.logo_url}
            logoNegativeUrl={enterprise.logo_negative_url}
            alt=""
            className="size-full object-contain"
          />
        ) : (
          <AvatarFallback aria-hidden="true" className="bg-secondary">
            {initials(enterprise.name)}
          </AvatarFallback>
        )}
      </Avatar>
      <Link
        href={`/enterprises/${enterprise.id}`}
        className="focus-visible:ring-ring truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-2"
      >
        {enterprise.name}
      </Link>
    </div>
  );
}

export function buildEnterpriseColumns(
  t: Translate,
  onSave: (enterprise: Enterprise, patch: EnterprisePatch) => Promise<void>,
): Column<Enterprise>[] {
  const editor = (enterprise: Enterprise) => ({
    grid: ENTERPRISE_GRID,
    errorMessage: t("couldNotUpdateEnterprise"),
    errorTitle: enterprise.name,
  });

  return [
    {
      id: "name",
      header: t("roomEnterpriseColumn"),
      sortValue: (e) => e.name.toLowerCase(),
      cell: (e) => <EnterpriseIdentity enterprise={e} />,
    },
    {
      id: "website",
      width: "w-[22%]",
      header: t("colWebsite"),
      sortValue: (e) => websiteLabel(e.website).toLowerCase(),
      className: "text-muted-foreground @max-5xl:hidden",
      headerClassName: "@max-5xl:hidden",
      editable: true,
      cell: (e) => (
        <InlineTextCell
          {...editor(e)}
          fieldLabel={t("colWebsite")}
          value={websiteLabel(e.website)}
          onSave={async (next) => {
            if (next === websiteLabel(e.website)) return true;
            const website = websiteFromLabel(next, e.website);
            if (website === undefined) {
              toast.error(t("invalidUrl"), e.name);
              return false;
            }
            await onSave(e, { website });
            return true;
          }}
        />
      ),
    },
    {
      id: "kind",
      width: "w-36",
      header: t("enterpriseKindLabel"),
      sortValue: (e) => e.kind,
      editable: true,
      cell: (e) => (
        <InlineSelectCell
          {...editor(e)}
          className="-mx-1"
          fieldLabel={t("enterpriseKindLabel")}
          value={e.kind}
          options={[...KINDS]}
          labelForOption={(kind) => kindLabel(t, kind)}
          onSave={async (next) => {
            await onSave(e, { kind: next as Enterprise["kind"] });
            return true;
          }}
        />
      ),
    },
    {
      id: "priority",
      width: "w-24",
      header: t("priorityLabel"),
      sortValue: (e) => e.priority ?? Number.POSITIVE_INFINITY,
      className: "tabular-nums",
      editable: true,
      cell: (e) => (
        <InlineTextCell
          {...editor(e)}
          fieldLabel={t("priorityLabel")}
          value={e.priority === null ? "" : String(e.priority)}
          onSave={async (next) => {
            const priority = priorityFromText(next);
            if (priority === undefined) {
              toast.error(t("mustBePositiveWholeNumber"), t("priorityLabel"));
              return false;
            }
            if (priority !== e.priority) await onSave(e, { priority });
            return true;
          }}
        />
      ),
    },
    {
      id: "visibility",
      width: "w-52",
      header: t("colVisibility"),
      // Visible first, then scheduled by date, then hidden.
      sortValue: (e) => (e.visibility === "visible" ? "0" : `1${e.available_from ?? "~"}`),
      cell: (e) => <PublicationCell visibility={e.visibility} availableFrom={e.available_from} />,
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

export function EnterpriseRowActions({
  enterprise,
  onVisibility,
}: {
  enterprise: Enterprise;
  onVisibility: SetVisibility;
}) {
  const { t } = useLocale();
  return (
    <EditableRowActions
      grid={ENTERPRISE_GRID}
      name={enterprise.name}
      href={editHref(enterprise)}
      actions={menuActions(enterprise, t, onVisibility)}
    />
  );
}

export function EnterpriseMobileRow({
  enterprise,
  showPriority = true,
  control,
  onVisibility,
}: {
  enterprise: Enterprise;
  showPriority?: boolean;
  /** Extra trailing control, e.g. a drag handle. */
  control?: React.ReactNode;
  onVisibility: SetVisibility;
}) {
  const { t } = useLocale();
  const router = useRouter();
  return (
    <div className="px-1 py-2.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <EnterpriseIdentity enterprise={enterprise} />
        <div className="flex shrink-0 items-center gap-1">
          <RowActions
            menuOnly
            menuLabel={t("rowActionsAria", { name: enterprise.name })}
            actions={[
              {
                id: "edit",
                label: t("edit"),
                icon: <PencilIcon aria-hidden="true" />,
                onSelect: () => router.push(editHref(enterprise)),
              },
              ...menuActions(enterprise, t, onVisibility),
            ]}
          />
          {control}
        </div>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-baseline gap-x-3 gap-y-1 pl-9 text-xs">
        <span>{kindLabel(t, enterprise.kind)}</span>
        {showPriority && enterprise.priority !== null && (
          <span>{t("priorityGroupLabel", { priority: enterprise.priority })}</span>
        )}
        <PublicationCell
          visibility={enterprise.visibility}
          availableFrom={enterprise.available_from}
        />
      </div>
    </div>
  );
}
