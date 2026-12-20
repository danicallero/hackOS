"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/common/page-header";
import { UnderlineNav } from "@/components/common/underline-nav";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { Section } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { ComponentsSpecimen } from "./components-specimen";
import { InboxSpecimen, IndexSpecimen } from "./list-specimens";
import { ConsoleSpecimen, DashboardSpecimen } from "./live-specimens";
import { RecordSpecimen, SettingsSpecimen } from "./record-specimens";
import { DESIGN_SYSTEM_VIEWS, type DesignSystemView, designSystemHref } from "./samples";

const SPECIMENS: Record<DesignSystemView, () => React.ReactNode> = {
  index: IndexSpecimen,
  record: RecordSpecimen,
  inbox: InboxSpecimen,
  settings: SettingsSpecimen,
  dashboard: DashboardSpecimen,
  console: ConsoleSpecimen,
  components: ComponentsSpecimen,
};

/**
 * The living reference of docs/ui-standard.md: one view per page template,
 * each built from the shared primitives with synthetic data (R51), then the
 * components. Nothing here reads or changes application data.
 */
export default function DesignSystemPage() {
  return (
    <div className="min-h-dvh bg-shell">
      <PublicTopBar />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl px-4 pt-6 pb-16 outline-none sm:px-6"
      >
        <Suspense>
          <DesignSystemViews />
        </Suspense>
      </main>
    </div>
  );
}

function DesignSystemViews() {
  const { t } = useLocale();
  const requested = useSearchParams().get("view");
  const view = DESIGN_SYSTEM_VIEWS.find((item) => item.id === requested) ?? DESIGN_SYSTEM_VIEWS[0];
  const Specimen = SPECIMENS[view.id];
  return (
    <>
      <PageHeader
        title={t("designSystemTitle")}
        reserveNavigation={false}
        nav={
          <UnderlineNav
            label={t("designSystemTitle")}
            items={DESIGN_SYSTEM_VIEWS.map((item) => ({
              href: designSystemHref(item.id),
              label: t(item.label),
              current: item.id === view.id,
            }))}
          />
        }
      />
      {view.anatomy ? (
        <div className="space-y-3">
          <p className="type-meta">{t(view.anatomy)}</p>
          {/* A screen shown inside the page: the frame bounds the specimen's own canvas. */}
          <Section
            padding="none"
            aria-label={t(view.label)}
            data-specimen={view.id}
            className="bg-shell px-4 py-6 md:px-8"
          >
            <Specimen />
          </Section>
        </div>
      ) : (
        <Specimen />
      )}
    </>
  );
}
