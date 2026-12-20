"use client";

// Libraries (H12/H25, H61): the shared reference catalogs that feed application
// forms, profiles and help requests, on the settings template
// (docs/ui-standard.md §1 T4) with one section per catalog. Each section is a
// self-contained manager; categories are gated by HELPDESK_MANAGE, the rest by
// INTOLERANCES_MANAGE.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useSearchParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { SettingsLayout } from "@/components/common/settings-layout";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { CategoryManager } from "./category-manager";
import { DegreesManager } from "./degrees-manager";
import { IntolerancesManager } from "./intolerances-manager";
import { ShirtSizesManager } from "./shirt-sizes-manager";
import { UniversitiesManager } from "./universities-manager";

const CATALOGUES = ["intolerances", "shirt-sizes", "universities", "degrees"] as const;
type Catalogue = (typeof CATALOGUES)[number] | "categories";

export default function LibrariesSettingsPage() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const canManage = useCan(CAPABILITIES.INTOLERANCES_MANAGE);
  const canManageCategories = useCan(CAPABILITIES.HELPDESK_MANAGE);

  const labels: Record<Catalogue, string> = {
    intolerances: t("foodIntolerances"),
    "shirt-sizes": t("shirtSizesGroup"),
    universities: t("universitiesTab"),
    degrees: t("degreesTab"),
    categories: t("categoriesTab"),
  };
  const visible: Catalogue[] = [
    ...(canManage ? CATALOGUES : []),
    ...(canManageCategories ? (["categories"] as const) : []),
  ];
  const requested = searchParams.get("tab");
  const active = visible.find((catalogue) => catalogue === requested) ?? null;
  const shown = active ?? visible[0];

  if (!shown) return <AccessDenied ask={t("noLibrariesAccessDesc")} />;

  return (
    <SettingsLayout
      title={t("libraries")}
      groups={[
        {
          id: "catalogues",
          items: visible.map((catalogue) => ({
            id: catalogue,
            label: labels[catalogue],
            href: `/settings/libraries?tab=${catalogue}`,
          })),
        },
      ]}
      active={active}
      indexHref="/settings/libraries"
    >
      <div key={shown}>
        {shown === "intolerances" && <IntolerancesManager />}
        {shown === "shirt-sizes" && <ShirtSizesManager />}
        {shown === "universities" && <UniversitiesManager />}
        {shown === "degrees" && <DegreesManager />}
        {shown === "categories" && <CategoryManager />}
      </div>
    </SettingsLayout>
  );
}
