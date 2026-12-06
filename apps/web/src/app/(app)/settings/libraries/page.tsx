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
import { TabBar } from "@/components/common/tab-bar";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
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
  const { tab, setTab } = useUrlTab({
    values: [
      ...(catalogues ? (["intolerances", "shirt-sizes", "universities", "degrees"] as const) : []),
      ...(categories ? (["categories"] as const) : []),
    ],
    defaultValue: catalogues ? "intolerances" : "categories",
  });
  return (
    <PageLayout width="reading">
      <PageHeader title={t("libraries")} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabBar>
          {catalogues && (
            <>
              <TabsTrigger value="intolerances">{t("foodIntolerances")}</TabsTrigger>
              <TabsTrigger value="shirt-sizes">{t("shirtSizesGroup")}</TabsTrigger>
              <TabsTrigger value="universities">{t("universitiesTab")}</TabsTrigger>
              <TabsTrigger value="degrees">{t("degreesTab")}</TabsTrigger>
            </>
          )}
          {categories && <TabsTrigger value="categories">{t("categoriesTab")}</TabsTrigger>}
        </TabBar>
        {catalogues && (
          <>
            <TabsContent value="intolerances" className="pt-2">
              <IntolerancesManager />
            </TabsContent>
            <TabsContent value="shirt-sizes" className="pt-2">
              <ShirtSizesManager />
            </TabsContent>
            <TabsContent value="universities" className="pt-2">
              <UniversitiesManager />
            </TabsContent>
            <TabsContent value="degrees" className="pt-2">
              <DegreesManager />
            </TabsContent>
          </>
        )}
        {categories && (
          <TabsContent value="categories" className="pt-2">
            <CategoryManager />
          </TabsContent>
        )}
      </Tabs>
    </PageLayout>
  );
}
