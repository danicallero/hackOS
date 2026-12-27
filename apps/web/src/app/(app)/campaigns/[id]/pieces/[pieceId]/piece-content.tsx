"use client";

import { campaignTemplate } from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { Property, PropertyList } from "@/components/common/property-list";
import { fieldName, imageName, valueName } from "@/lib/campaign-template-copy";
import { useLocale } from "@/lib/i18n";
import { CampaignImage } from "../../campaign-image";

/** What a template declares, in its order, and then what it no longer takes. */
export function inputNames(templateId: string, variant: CampaignPieceVariant | undefined) {
  const template = campaignTemplate(templateId);
  const fields = [...(template?.requiredFields ?? []), ...(template?.optionalFields ?? [])];
  const images = [...(template?.requiredImages ?? []), ...(template?.optionalImages ?? [])];
  const undeclared = (values: object, declared: string[]) =>
    Object.keys(values).filter((name) => !declared.includes(name));
  return {
    fields,
    images,
    oldFields: undeclared(variant?.fields ?? {}, fields),
    oldImages: undeclared(variant?.images ?? {}, images),
  };
}

/** One language of a version, to read. */
export function PieceContent({
  campaignId,
  templateId,
  language,
  variant,
  title,
}: {
  campaignId: number;
  templateId: string;
  language: Language;
  variant: CampaignPieceVariant;
  title: string;
}) {
  const { t } = useLocale();
  const names = inputNames(templateId, variant);
  const fields = [...names.fields, ...names.oldFields].filter((name) => variant.fields[name]);
  const images = [...names.images, ...names.oldImages].filter((name) => variant.images[name]);
  if (fields.length + images.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("campaignPieceLanguageEmpty")}</p>;
  }
  return (
    <PropertyList title={title} fold={false}>
      {fields.map((name) => (
        <Property key={name} label={fieldName(name, t)}>
          <span lang={language}>{valueName(templateId, name, variant.fields[name] ?? "", t)}</span>
        </Property>
      ))}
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
