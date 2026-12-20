"use client";

// Libraries (H12/H25): the shared reference catalogs that feed application
// forms and profiles — food intolerances, t-shirt sizes, and the university
// directory — under one page, all guarded by INTOLERANCES_MANAGE. Each tab is
// a self-contained manager (list + create/edit/delete, or for shirt sizes a
// single ordered list saved as one event_config field).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SectionNavigation } from "@/components/common/section-navigation";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { CategoryManager } from "./category-manager";
import { DegreesManager } from "./degrees-manager";
import { IntolerancesManager } from "./intolerances-manager";
import { ShirtSizesManager } from "./shirt-sizes-manager";
import { UniversitiesManager } from "./universities-manager";

export default function LibrariesSettingsPage() {
  const { t } = useLocale();
  const canManage = useCan(CAPABILITIES.INTOLERANCES_MANAGE);
  const canManageCategories = useCan(CAPABILITIES.HELPDESK_MANAGE);

  if (!canManage && !canManageCategories) return <AccessDenied ask={t("noLibrariesAccessDesc")} />;

  return <LibrariesSettingsContent catalogues={canManage} categories={canManageCategories} />;
}

function LibrariesSettingsContent({
  catalogues,
  categories,
}: {
  catalogues: boolean;
  categories: boolean;
}) {
  const { t } = useLocale();
  const { tab, hrefFor } = useUrlTab({
    values: [
      ...(catalogues ? (["intolerances", "shirt-sizes", "universities", "degrees"] as const) : []),
      ...(categories ? (["categories"] as const) : []),
    ],
    defaultValue: catalogues ? "intolerances" : "categories",
  });
  const views = [
    ...(catalogues
      ? ([
          ["intolerances", t("foodIntolerances")],
          ["shirt-sizes", t("shirtSizesGroup")],
          ["universities", t("universitiesTab")],
          ["degrees", t("degreesTab")],
        ] as const)
      : []),
    ...(categories ? ([["categories", t("categoriesTab")]] as const) : []),
  ];
  return (
    <PageLayout width="reading">
      <PageHeader
        title={t("libraries")}
        nav={
          <SectionNavigation
            label={t("libraries")}
            items={views.map(([value, label]) => ({
              href: hrefFor(value),
              label,
              current: tab === value,
            }))}
          />
        }
      />
      {tab === "intolerances" && <IntolerancesManager />}
      {tab === "shirt-sizes" && <ShirtSizesManager />}
      {tab === "universities" && <UniversitiesManager />}
      {tab === "degrees" && <DegreesManager />}
      {tab === "categories" && <CategoryManager />}
    </PageLayout>
  );
}
