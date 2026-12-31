"use client";

import {
  type CampaignTemplateSpec,
  campaignFieldProblems,
} from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant, CampaignRenderProblem } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useId, useState } from "react";
import { DisclosureButton, DisclosureRegion } from "@/components/common/disclosure-button";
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
  /** Null for one this page does not know. */
  template: CampaignTemplateSpec | null;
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
  return (
    <PieceLanguages draft={props.draft} language={language} onLanguageChange={onLanguageChange}>
      <LanguagePanel key={`${language}-${props.draft.round}`} {...props} language={language} />
    </PieceLanguages>
  );
}

export function PieceLanguages({
  draft: { content, base, problems },
  language,
  onLanguageChange,
  children,
}: {
  draft: PieceDraft;
  language: Language;
  onLanguageChange: (language: Language) => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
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
        {children}
      </TabsContent>
    </Tabs>
  );
}

export function NoLanguage({
  language,
  draft,
  canAdd,
}: {
  language: Language;
  draft: PieceDraft;
  canAdd: boolean;
}) {
  const { t } = useLocale();
  return (
    <MissingLanguage
      title={t("campaignPieceNoLanguage", { language: languageName(language) })}
      written={LANGS.filter((lang) => draft.content[lang])}
      canAdd={canAdd}
      onAdd={(from) => draft.addLanguage(language, from && draft.content[from])}
    />
  );
}

/** Nothing for the only language there is. */
export function RemoveLanguage({ language, draft }: { language: Language; draft: PieceDraft }) {
  const { t } = useLocale();
  if (LANGS.every((lang) => lang === language || !draft.content[lang])) return null;
  return (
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
  );
}

function LanguagePanel({ language, ...props }: LanguageProps & { language: Language }) {
  const { campaignId, template, draft, showsForm, readOnly } = props;
  const variant = draft.content[language];
  if (!variant) {
    return <NoLanguage language={language} draft={draft} canAdd={showsForm && !readOnly} />;
  }
  if (!showsForm || !template) {
    return (
      <PieceContent
        campaignId={campaignId}
        template={template}
        language={language}
        variant={variant}
        title={languageName(language)}
      />
    );
  }
  return (
    <div className="space-y-(--page-section-gap)">
      <VariantInputs {...props} language={language} template={template} variant={variant} />
      {!readOnly && <RemoveLanguage language={language} draft={draft} />}
    </div>
  );
}

export function VariantInputs({
  campaignId,
  draft,
  readOnly,
  language,
  template,
  variant,
}: Pick<LanguageProps, "campaignId" | "draft" | "readOnly"> & {
  language: Language;
  template: CampaignTemplateSpec;
  variant: CampaignPieceVariant;
}) {
  const names = inputNames(template, variant);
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
  // The company gives its name, so nobody has to write it unless the logo was uploaded.
  const isUploaded = logos.some((name) => variant.images[name] !== undefined);
  const named = isUploaded ? undefined : template.companies?.nameField;
  const main = names.requiredFields.filter((name) => name !== named);
  const more = names.fields.filter((name) => !main.includes(name));
  const moreImages = names.images.filter(
    (name) => !logos.includes(name) && !template.requiredImages?.includes(name),
  );
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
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
          onChooseOne={(company, known) => draft.setCompany(language, template, company, known)}
          uploads={logos.length > 0 ? logos.map(image) : null}
        />
      )}
      {main.map(field)}
      {names.images
        .filter((name) => !logos.includes(name) && !moreImages.includes(name))
        .map(image)}
      {more.length + moreImages.length > 0 && (
        <MoreInputs
          startsOpen={
            main.length === 0 ||
            more.some((name) => name !== named && variant.fields[name]?.trim()) ||
            moreImages.some((name) => variant.images[name] !== undefined)
          }
          needed={
            campaignFieldProblems(template, variant.fields).some(
              ({ name, reason }) => reason !== "missing" && more.includes(name),
            ) ||
            draft.problems.some(
              ({ language: other, name }) =>
                other === language && [...more, ...moreImages].includes(name ?? ""),
            )
          }
        >
          {moreImages.map(image)}
          {more.map(field)}
        </MoreInputs>
      )}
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

/** What a piece can do without, folded until something in it is written or has to be put right. */
function MoreInputs({
  startsOpen,
  needed,
  children,
}: {
  startsOpen: boolean;
  needed: boolean;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(startsOpen);
  const isOpen = open || needed;
  return (
    <div className="grid min-w-0 gap-4 sm:col-span-2">
      <div>
        <DisclosureButton open={isOpen} controls={id} onOpenChange={setOpen}>
          {t("campaignPieceMore")}
        </DisclosureButton>
      </div>
      <DisclosureRegion id={id} open={isOpen} className="grid items-start gap-4 sm:grid-cols-2">
        {children}
      </DisclosureRegion>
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
