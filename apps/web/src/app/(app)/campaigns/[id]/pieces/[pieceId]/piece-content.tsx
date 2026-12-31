"use client";

import {
  type CampaignTemplateSpec,
  chosenCampaignCompanies,
  takesCampaignCompanies,
} from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { Property, PropertyList } from "@/components/common/property-list";
import { fieldName, imageName, valueName } from "@/lib/campaign-template-copy";
import { useLocale } from "@/lib/i18n";
import { CampaignImage } from "../../campaign-image";
import { usePieceCompanies } from "./use-piece-companies";

/** `item1Detail` says more about `item1`, so they are read together. */
const subjectOf = (name: string, names: readonly string[]) =>
  names.find((other) => name.startsWith(other) && /^[A-Z]/.test(name.slice(other.length))) ?? name;

/** What a template declares, each field with what says more about it, and then what it no longer takes. */
export function inputNames(
  template: CampaignTemplateSpec | null,
  variant: CampaignPieceVariant | undefined,
) {
  const required = template?.requiredFields ?? [];
  const optional = template?.optionalFields ?? [];
  const declared = [...required, ...optional];
  const grouped = (names: readonly string[]) =>
    names
      .filter((name) => subjectOf(name, declared) === name)
      .flatMap((subject) => declared.filter((name) => subjectOf(name, declared) === subject));
  const requiredFields = grouped(required);
  const optionalFields = grouped(optional);
  const fields = [...requiredFields, ...optionalFields];
  const images = [...(template?.requiredImages ?? []), ...(template?.optionalImages ?? [])];
  const undeclared = (values: object, known: string[]) =>
    Object.keys(values).filter((name) => !known.includes(name));
  return {
    requiredFields,
    optionalFields,
    fields,
    images,
    oldFields: undeclared(variant?.fields ?? {}, fields),
    oldImages: undeclared(variant?.images ?? {}, images),
  };
}

/** Null when the piece takes no logo from Empresas. */
function useCompanyNames(
  template: CampaignTemplateSpec | null,
  variant: CampaignPieceVariant,
): string | null {
  const { t } = useLocale();
  const { companies, error } = usePieceCompanies(template);
  if (!template || !takesCampaignCompanies(template, variant)) return null;
  if (!variant.companies) return t("campaignCompaniesAll");
  if (!companies) return error === null ? null : t("couldNotLoadEnterprises");
  const chosen = chosenCampaignCompanies(template, variant.companies, companies);
  const gone = variant.companies.length - chosen.length;
  const names = chosen
    .map(({ name, isPublic }) => (isPublic ? name : t("campaignCompanyHiddenName", { name })))
    .join(", ");
  return (
    [names, gone > 0 && t("campaignCompaniesGone", { count: gone })].filter(Boolean).join(". ") ||
    null
  );
}

/** One language of a version, to read. */
export function PieceContent({
  campaignId,
  template,
  language,
  variant,
  title,
}: {
  campaignId: number;
  /** Null for one this page does not know. */
  template: CampaignTemplateSpec | null;
  language: Language;
  variant: CampaignPieceVariant;
  title: string;
}) {
  const { t } = useLocale();
  const names = inputNames(template, variant);
  const fields = [...names.fields, ...names.oldFields].filter((name) => variant.fields[name]);
  const images = [...names.images, ...names.oldImages].filter((name) => variant.images[name]);
  const companies = useCompanyNames(template, variant);
  if (fields.length + images.length === 0 && companies === null) {
    return <p className="text-sm text-muted-foreground">{t("campaignPieceLanguageEmpty")}</p>;
  }
  return (
    <PropertyList title={title} fold={false}>
      {fields.map((name) => (
        <Property key={name} label={fieldName(name, t)}>
          <span lang={language}>
            {valueName(template?.id ?? "", name, variant.fields[name] ?? "", t)}
          </span>
        </Property>
      ))}
      {companies && <Property label={t("companies")}>{companies}</Property>}
      {images.map((name) => (
        <Property key={`image-${name}`} label={imageName(name, t)}>
          <CampaignImage
            campaignId={campaignId}
            assetId={variant.images[name] as number}
            alt={imageName(name, t)}
            className="size-24"
          />
        </Property>
      ))}
    </PropertyList>
  );
}
