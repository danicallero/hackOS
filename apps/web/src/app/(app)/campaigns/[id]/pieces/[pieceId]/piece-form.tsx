"use client";

import { type CampaignTemplateSpec, campaignTemplate } from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant, CampaignRenderProblem } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { surfaceVariants } from "@/components/ui/surface";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { sameVariant } from "@/lib/campaign-pieces";
import { fieldName, imageName, problemText } from "@/lib/campaign-template-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { focusTabPanel } from "../../focus-tab-panel";
import { MissingLanguage } from "../../missing-language";
import { PieceCompanies } from "./piece-companies";
import { inputNames, PieceContent } from "./piece-content";
import { PieceImageField } from "./piece-image-field";
import { PieceTextField } from "./piece-text-field";
import { type PieceDraft, type PieceInput, pieceInputId } from "./use-piece-draft";

interface LanguageProps {
  campaignId: number;
  templateId: string;
  draft: PieceDraft;
  /** Someone who can write, or who already has text here that must not go away. */
  showsForm: boolean;
  readOnly: boolean;
}

export function PieceForm({
  language,
  onLanguageChange,
  ...props
}: LanguageProps & { language: Language; onLanguageChange: (language: Language) => void }) {
  const { t } = useLocale();
  const { content, base, problems } = props.draft;
  return (
    <Tabs value={language} onValueChange={(next) => onLanguageChange(next as Language)}>
      <UnderlineNav
        label={t("campaignPieceLanguages")}
        value={language}
        onValueChange={onLanguageChange}
        items={LANGS.map((value) => {
          const count = problems.filter((problem) => problem.language === value).length;
          return {
            value,
            label: languageName(value),
            unsaved: !sameVariant(content[value], base.content[value]),
            badge: count > 0 && (
              <StatusBadge tone="danger">{t("campaignPieceProblems", { count })}</StatusBadge>
            ),
          };
        })}
      />
      <TabsContent value={language} className="pt-4">
        <LanguagePanel key={`${language}-${props.draft.round}`} {...props} language={language} />
      </TabsContent>
    </Tabs>
  );
}

function LanguagePanel({ language, ...props }: LanguageProps & { language: Language }) {
  const { t } = useLocale();
  const { campaignId, templateId, draft, showsForm, readOnly } = props;
  const variant = draft.content[language];
  const template = campaignTemplate(templateId);
  if (!variant) {
    return (
      <MissingLanguage
        title={t("campaignPieceNoLanguage", { language: languageName(language) })}
        written={LANGS.filter((lang) => draft.content[lang])}
        canAdd={showsForm && !readOnly}
        onAdd={(from) => draft.addLanguage(language, from && draft.content[from])}
      />
    );
  }
  if (!showsForm || !template) {
    return (
      <PieceContent
        campaignId={campaignId}
        templateId={templateId}
        language={language}
        variant={variant}
        title={languageName(language)}
      />
    );
  }
  const isOnly = LANGS.every((lang) => lang === language || !draft.content[lang]);
  return (
    <div className="space-y-(--page-section-gap)">
      <VariantInputs {...props} language={language} template={template} variant={variant} />
      {!isOnly && !readOnly && (
        <Button
          type="button"
          variant="outline"
          onClick={(event) => {
            focusTabPanel(event.currentTarget);
            draft.removeLanguage(language);
          }}
        >
          {t("campaignPieceRemoveLanguage", { language: languageName(language) })}
        </Button>
      )}
    </div>
  );
}

function VariantInputs({
  campaignId,
  templateId,
  draft,
  readOnly,
  language,
  template,
  variant,
}: LanguageProps & {
  language: Language;
  template: CampaignTemplateSpec;
  variant: CampaignPieceVariant;
}) {
  const names = inputNames(templateId, variant);
  const logos = names.images.filter((name) => template.companies?.images.includes(name));
  const problemOf = ({ part, name }: PieceInput) =>
    draft.problems.find(
      (problem) => problem.language === language && problem.part === part && problem.name === name,
    );
  const field = (name: string) => {
    const input: PieceInput = { language, part: "field", name };
    return (
      <PieceTextField
        key={`field-${name}`}
        input={input}
        template={template}
        content={draft.content}
        problem={problemOf(input)}
        readOnly={readOnly}
        onChange={(value) => draft.setInput(input, value)}
      />
    );
  };
  const image = (name: string) => {
    const input: PieceInput = { language, part: "image", name };
    return (
      <PieceImageField
        key={`image-${name}`}
        campaignId={campaignId}
        input={input}
        assetId={variant.images[name]}
        required={template.requiredImages?.includes(name) ?? false}
        problem={problemOf(input)}
        readOnly={readOnly}
        onChange={(value) => {
          const { [name]: _removed, ...uploaded } = variant.images;
          const isLast = !logos.some((logo) => uploaded[logo] !== undefined);
          // Without its last upload the piece would go back to the logos of Empresas by itself.
          const isAll = template.companies?.byDefault === "all";
          if (value === null && isAll && logos.includes(name) && isLast) {
            draft.setLogos(language, logos, { images: {}, companies: [] });
          } else {
            draft.setInput(input, value);
          }
        }}
      />
    );
  };
  const old = [
    ...names.oldFields.map((name) => ({ language, part: "field" as const, name })),
    ...names.oldImages.map((name) => ({ language, part: "image" as const, name })),
  ];
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {names.requiredFields.map(field)}
      {template.companies && (
        <PieceCompanies
          template={template}
          place={template.companies}
          language={language}
          variant={variant}
          problem={draft.problems.find(
            (problem) =>
              problem.language === language &&
              problem.part === "image" &&
              template.companies?.images.includes(problem.name ?? ""),
          )}
          readOnly={readOnly}
          onChange={(next) => draft.setLogos(language, template.companies?.images ?? [], next)}
          uploads={logos.length > 0 ? logos.map(image) : null}
        />
      )}
      {names.images.filter((name) => !logos.includes(name)).map(image)}
      {names.optionalFields.map(field)}
      {names.fields.length + names.images.length === 0 && <NothingToFill />}
      {old.map((input) => (
        <OldInput
          key={pieceInputId(input)}
          input={input}
          value={input.part === "field" ? variant.fields[input.name] : undefined}
          problem={problemOf(input)}
          readOnly={readOnly}
          onRemove={() => draft.setInput(input, null)}
        />
      ))}
    </div>
  );
}

function NothingToFill() {
  const { t } = useLocale();
  return <p className="text-sm text-muted-foreground">{t("campaignPieceNothingToFill")}</p>;
}

/** What the template took once: kept until someone removes it, because it cannot be rendered. */
function OldInput({
  input,
  value,
  problem,
  readOnly,
  onRemove,
}: {
  input: PieceInput;
  value: string | undefined;
  problem?: CampaignRenderProblem;
  readOnly: boolean;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const name = input.part === "field" ? fieldName(input.name, t) : imageName(input.name, t);
  return (
    <div
      className={cn(
        surfaceVariants({ padding: "compact" }),
        "flex items-start justify-between gap-3 text-sm sm:col-span-2",
      )}
    >
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{name}</p>
        {value && <p className="wrap-anywhere">{value}</p>}
        {problem ? (
          <FieldError className="pb-0">{problemText(problem, t)}</FieldError>
        ) : (
          <p className="text-muted-foreground">{t("campaignProblem_unknown")}</p>
        )}
      </div>
      <Button
        id={pieceInputId(input)}
        type="button"
        variant="outline"
        disabled={readOnly}
        onClick={onRemove}
      >
        {t("remove")}
      </Button>
    </div>
  );
}
