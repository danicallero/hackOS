"use client";

import { type CampaignTemplateSpec, campaignTemplate } from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant, CampaignRenderProblem } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { surfaceVariants } from "@/components/ui/surface";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { sameVariant } from "@/lib/campaign-pieces";
import { fieldName, imageName, problemText } from "@/lib/campaign-template-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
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
  const removeLanguage = useRemoveLanguage(props.draft);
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
        <LanguagePanel
          key={language}
          {...props}
          language={language}
          onRemove={() => removeLanguage(language)}
        />
      </TabsContent>
    </Tabs>
  );
}

/** Its Undo goes away as soon as it could overwrite something newer. */
function useRemoveLanguage(draft: PieceDraft) {
  const { t } = useLocale();
  const [removed, setRemoved] = useState<{ language: Language; epoch: number; toast: string }>();
  const undoToast =
    removed?.epoch === draft.epoch && !draft.content[removed.language] ? removed.toast : undefined;
  useEffect(() => {
    if (undoToast) return () => toast.dismiss(undoToast);
  }, [undoToast]);

  return (language: Language) => {
    const variant = draft.content[language];
    draft.removeLanguage(language);
    const id = toast.success(
      t("campaignPieceLanguageRemoved", { language: languageName(language) }),
      { compactTitle: t("remove"), undo: () => draft.addLanguage(language, variant) },
    );
    setRemoved({ language, epoch: draft.epoch, toast: id });
  };
}

/** Adding or removing the language takes away the button that was pressed. */
function useKeptFocus(hasVariant: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(hasVariant);
  useEffect(() => {
    if (shown.current === hasVariant) return;
    shown.current = hasVariant;
    if (document.activeElement !== document.body) return;
    panel.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
  }, [hasVariant]);
  return panel;
}

interface LanguagePanelProps extends LanguageProps {
  language: Language;
  onRemove: () => void;
}

function LanguagePanel(props: LanguagePanelProps) {
  const panel = useKeptFocus(props.draft.content[props.language] !== undefined);
  return (
    <div ref={panel}>
      <LanguageContent {...props} />
    </div>
  );
}

function LanguageContent({ language, onRemove, ...props }: LanguagePanelProps) {
  const { t } = useLocale();
  const { campaignId, templateId, draft, showsForm, readOnly } = props;
  const variant = draft.content[language];
  const template = campaignTemplate(templateId);
  if (!variant) {
    return <MissingLanguage language={language} draft={draft} canAdd={showsForm && !readOnly} />;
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
        <Button type="button" variant="outline" onClick={onRemove}>
          {t("campaignPieceRemoveLanguage", { language: languageName(language) })}
        </Button>
      )}
    </div>
  );
}

function MissingLanguage({
  language,
  draft,
  canAdd,
}: {
  language: Language;
  draft: PieceDraft;
  canAdd: boolean;
}) {
  const { t } = useLocale();
  const others = LANGS.filter((lang) => draft.content[lang]);
  return (
    <EmptyState
      inline
      art="list"
      title={t("campaignPieceNoLanguage", { language: languageName(language) })}
      action={
        canAdd && (
          <div className="flex flex-wrap justify-center gap-2">
            {others.map((other) => (
              <Button
                key={other}
                type="button"
                variant="outline"
                onClick={() => draft.addLanguage(language, draft.content[other])}
              >
                {t("campaignPieceCopyLanguage", { language: languageName(other) })}
              </Button>
            ))}
            <Button type="button" variant="outline" onClick={() => draft.addLanguage(language)}>
              {t("campaignPieceBlankLanguage")}
            </Button>
          </div>
        )
      }
    />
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
        epoch={draft.epoch}
        input={input}
        assetId={variant.images[name]}
        required={template.requiredImages?.includes(name) ?? false}
        problem={problemOf(input)}
        readOnly={readOnly}
        onChange={(value) => draft.setInput(input, value)}
      />
    );
  };
  const old = [
    ...names.oldFields.map((name) => ({ language, part: "field" as const, name })),
    ...names.oldImages.map((name) => ({ language, part: "image" as const, name })),
  ];
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {template.requiredFields.map(field)}
      {names.images.map(image)}
      {template.optionalFields.map(field)}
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
