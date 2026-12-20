"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { PageLayout } from "@/components/common/page-layout";
import { LimitedSection, PageSection } from "@/components/common/page-section";
import { PageToolbar } from "@/components/common/page-toolbar";
import { SearchField } from "@/components/common/search-field";
import { ShellBanner } from "@/components/layout/shell-banner";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview } from "./doc-kit";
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
    { name: "label", type: "string", description: "dsPropPageToolbarLabel", required: true },
    { name: "className", type: "string", description: "dsPropClassName" },
  ],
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
  guidelines: [{ do: { text: "dsDocPageLayoutDo1" }, dont: { text: "dsDocPageLayoutDont1" } }],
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
    { name: "title", type: "string", description: "dsPropLimitedSectionTitle", required: true },
    {
      name: "children",
      type: "ReactNode[]",
      description: "dsPropLimitedSectionChildren",
      required: true,
    },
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
    {
      name: "tone",
      type: '"warning" | "info"',
      description: "dsPropShellBannerTone",
      required: true,
    },
    {
      name: "icon / action",
      type: "ReactNode",
      description: "dsPropShellBannerSlots",
      required: true,
    },
    { name: "children", type: "ReactNode", description: "dsPropChildren", required: true },
  ],
  related: ["alert", "toast"],
};
