"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { PageLayout } from "@/components/common/page-layout";
import { LimitedSection, PageSection } from "@/components/common/page-section";
import { PageToolbar } from "@/components/common/page-toolbar";
import { SearchField } from "@/components/common/search-field";
import { ShellBanner } from "@/components/common/shell-banner";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview, requiredProp, textGuideline } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

function ToolbarDemo() {
  const { t } = useLocale();
  return (
    <PageToolbar label={t("designSystemSamplePeople")}>
      <SearchField label={t("designSystemSampleSearch")} value="" onValueChange={() => {}} />
      <Button>{t("designSystemSampleInvite")}</Button>
    </PageToolbar>
  );
}

export const PAGE_TOOLBAR_DOC: ComponentDoc = {
  purpose: "dsDocPageToolbarPurpose",
  usage: "dsDocPageToolbarUsage",
  accessibility: "dsDocPageToolbarA11y",
  preview: (
    <Preview className="block">
      <ToolbarDemo />
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropPageToolbarLabel"),
    { name: "className", type: "string", description: "dsPropClassName" },
  ],
  guidelines: [textGuideline("dsDocPageToolbarDo1", "dsDocPageToolbarDont1")],
  related: ["search-field", "filter-menu", "segmented-control"],
};

function LayoutDemo() {
  const { t } = useLocale();
  return (
    <PageLayout width="reading" className="rounded-surface border border-dashed p-4">
      <PageSection title={t("designSystemSampleOverview")}>
        <p className="text-muted-foreground text-sm">{t("designSystemSampleInfoBody")}</p>
      </PageSection>
      <PageSection title={t("designSystemSampleProperties")}>
        <p className="text-muted-foreground text-sm">{t("designSystemSampleInfoBody")}</p>
      </PageSection>
    </PageLayout>
  );
}

function LayoutWidths() {
  return (
    <div className="w-full space-y-3">
      {(["workspace", "content", "reading"] as const).map((width) => (
        <MatrixRow key={width} label={width}>
          <PageLayout width={width} className="rounded-surface border border-dashed p-2 text-xs">
            {width}
          </PageLayout>
        </MatrixRow>
      ))}
    </div>
  );
}

export const PAGE_LAYOUT_DOC: ComponentDoc = {
  purpose: "dsDocPageLayoutPurpose",
  usage: "dsDocPageLayoutUsage",
  accessibility: "dsDocPageLayoutA11y",
  preview: (
    <Preview className="block">
      <LayoutDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <LayoutWidths />
    </Preview>
  ),
  props: [
    {
      name: "width",
      type: '"content" | "reading" | "workspace"',
      default: '"content"',
      description: "dsPropPageLayoutWidth",
    },
    { name: "className", type: "string", description: "dsPropClassName" },
  ],
  guidelines: [textGuideline("dsDocPageLayoutDo1", "dsDocPageLayoutDont1")],
  related: ["page-section", "surface", "page-toolbar"],
};

function LimitedDemo() {
  const { t } = useLocale();
  return (
    <LimitedSection title={t("designSystemSamplePeople")}>
      {SAMPLE_PEOPLE.slice(0, 9).map((person) => (
        <div key={person.id} className="px-2 py-2 text-sm">
          {person.name}
        </div>
      ))}
    </LimitedSection>
  );
}

export const LIMITED_SECTION_DOC: ComponentDoc = {
  purpose: "dsDocLimitedSectionPurpose",
  usage: "dsDocLimitedSectionUsage",
  accessibility: "dsDocLimitedSectionA11y",
  preview: (
    <Preview className="block">
      <LimitedDemo />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropLimitedSectionTitle"),
    requiredProp("children", "ReactNode[]", "dsPropLimitedSectionChildren"),
  ],
  related: ["page-section", "modal"],
};

export const SHELL_BANNER_DOC: ComponentDoc = {
  purpose: "dsDocShellBannerPurpose",
  usage: "dsDocShellBannerUsage",
  accessibility: "dsDocShellBannerA11y",
  preview: (
    <Preview className="block">
      <ShellBanner
        tone="warning"
        icon={<InfoIcon aria-hidden="true" />}
        action={<Button variant="outline">{"Verify"}</Button>}
      >
        {"Verify your email to apply."}
      </ShellBanner>
      <ShellBanner
        tone="info"
        icon={<InfoIcon aria-hidden="true" />}
        action={<Button variant="outline">{"Open"}</Button>}
      >
        {"Applications close on Friday."}
      </ShellBanner>
    </Preview>
  ),
  props: [
    requiredProp("tone", '"warning" | "info"', "dsPropShellBannerTone"),
    requiredProp("icon / action", "ReactNode", "dsPropShellBannerSlots"),
    requiredProp("children", "ReactNode", "dsPropChildren"),
  ],
  related: ["alert", "toast"],
};
