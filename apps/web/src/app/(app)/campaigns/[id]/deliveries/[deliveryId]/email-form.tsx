"use client";

import {
  CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH,
  CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH,
  type CampaignDeliveryProblem,
  type CampaignEmailContent,
  campaignEmailLanguage,
} from "@hackos/shared/campaigns";
import {
  EMAIL_CONTENT_FORMATS,
  EMAIL_CONTENT_LENGTH,
  type EmailContentFormat,
} from "@hackos/shared/email-content";
import type { Language } from "@hackos/shared/locale";
import type { ReactNode } from "react";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { problemsOfField, sameEmail } from "@/lib/campaign-deliveries";
import { deliveryProblemText, EMAIL_FORMAT } from "@/lib/campaign-delivery-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { focusTabPanel } from "../../focus-tab-panel";
import { MissingLanguage } from "../../missing-language";
import { TextLength } from "../../text-length";
import { EmailBodyField } from "./email-body-field";
import { EmailContent } from "./email-content";
import type { EmailDraft } from "./use-email-draft";

interface FormProps {
  campaignId: number;
  draft: EmailDraft;
  problems: readonly CampaignDeliveryProblem[];
  readOnly: boolean;
}

export function EmailForm({
  language,
  onLanguageChange,
  ...props
}: FormProps & { language: Language; onLanguageChange: (language: Language) => void }) {
  const { t } = useLocale();
  const { content, base } = props.draft;
  return (
    <Tabs value={language} onValueChange={(next) => onLanguageChange(next as Language)}>
      <UnderlineNav
        label={t("campaignPieceLanguages")}
        value={language}
        onValueChange={onLanguageChange}
        items={LANGS.map((value) => {
          const count = props.problems.filter((problem) => problem.language === value).length;
          return {
            value,
            label: languageName(value),
            unsaved: !sameEmail(content.email[value], base.email?.[value]),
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

function LanguagePanel({ language, ...props }: FormProps & { language: Language }) {
  const { t } = useLocale();
  const { draft, readOnly } = props;
  const { email } = draft.content;
  const content = email[language];
  if (!content) {
    const other = campaignEmailLanguage(email, language);
    return (
      <MissingLanguage
        title={t("campaignEmailNoLanguage", { language: languageName(language) })}
        description={
          other
            ? t("campaignEmailFallback", {
                language: languageName(language),
                other: languageName(other),
              })
            : undefined
        }
        written={LANGS.filter((lang) => email[lang])}
        canAdd={!readOnly}
        onAdd={(from) => draft.addLanguage(language, from && email[from])}
      />
    );
  }
  if (readOnly && !draft.dirty) return <EmailContent language={language} content={content} />;
  return <LanguageFields {...props} language={language} content={content} />;
}

function LanguageFields({
  campaignId,
  draft,
  problems,
  readOnly,
  language,
  content,
}: FormProps & { language: Language; content: CampaignEmailContent }) {
  const { t } = useLocale();
  const id = `email-${language}`;
  const write = (part: Partial<CampaignEmailContent>) => draft.write(language, part);
  const max = EMAIL_CONTENT_LENGTH[content.format];
  const bodyProblems = problemsOfField(problems, language, "body");
  return (
    <div className="grid gap-4">
      <EmailLine
        id={`${id}-subject`}
        label={t("campaignEmailSubject")}
        value={content.subject}
        max={CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH}
        problems={problemsOfField(problems, language, "subject")}
        required
        readOnly={readOnly}
        onChange={(subject) => write({ subject })}
      />
      <EmailLine
        id={`${id}-preheader`}
        label={t("campaignEmailPreheader")}
        value={content.preheader ?? ""}
        max={CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH}
        readOnly={readOnly}
        onChange={(preheader) => write({ preheader: preheader || null })}
      />
      <div className="grid gap-2">
        <Label htmlFor={`${id}-format`}>{t("campaignEmailFormat")}</Label>
        <Select
          value={content.format}
          disabled={readOnly}
          onValueChange={(format) => write({ format: format as EmailContentFormat })}
        >
          <SelectTrigger
            id={`${id}-format`}
            className="w-full sm:w-48"
            aria-describedby={content.body ? `${id}-format-note` : undefined}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EMAIL_CONTENT_FORMATS.map((format) => (
              <SelectItem key={format} value={format}>
                {EMAIL_FORMAT[format]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {content.body && (
          <p id={`${id}-format-note`} className="type-meta">
            {t("campaignEmailFormatHint")}
          </p>
        )}
      </div>
      <div className="grid min-w-0 gap-2">
        <EmailBodyField
          key={content.format}
          id={`${id}-body`}
          campaignId={campaignId}
          content={content}
          files={draft.content.files}
          readOnly={readOnly}
          invalid={bodyProblems.length > 0 || content.body.length > max}
          onChange={(body) => write({ body })}
          onAttach={draft.attach}
        />
        <FieldNote id={`${id}-body`} problems={bodyProblems}>
          <TextLength length={content.body.length} max={max} />
        </FieldNote>
      </div>
      {!readOnly && (
        <div>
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
        </div>
      )}
    </div>
  );
}

function EmailLine({
  id,
  label,
  value,
  max,
  problems = [],
  required = false,
  readOnly,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
  problems?: readonly CampaignDeliveryProblem[];
  required?: boolean;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      <Input
        id={id}
        autoComplete="off"
        aria-required={required || undefined}
        aria-invalid={problems.length > 0 || value.length > max || undefined}
        aria-describedby={`${id}-note`}
        readOnly={readOnly}
        value={value}
        // The API refuses what is not one plain line, and a paste can carry a tab.
        onChange={(event) => onChange(event.target.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " "))}
      />
      <FieldNote id={id} problems={problems}>
        <TextLength length={value.length} max={max} />
      </FieldNote>
    </div>
  );
}

function FieldNote({
  id,
  problems,
  children,
}: {
  id: string;
  problems: readonly CampaignDeliveryProblem[];
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div id={`${id}-note`} className="grid gap-1 type-meta">
      {problems.map((problem) => (
        <FieldError key={problem.reason} className="pb-0">
          {deliveryProblemText(problem, t)}
        </FieldError>
      ))}
      {children}
    </div>
  );
}
