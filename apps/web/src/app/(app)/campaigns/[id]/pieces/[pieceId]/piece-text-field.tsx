"use client";

import { CAMPAIGN_DESIGN_TEMPLATE } from "@hackos/shared/campaign-design";
import { CAMPAIGN_FIELD_MAX_LENGTH } from "@hackos/shared/campaign-render";
import { campaignTemplateExample } from "@hackos/shared/campaign-template-examples";
import type { CampaignTemplateSpec } from "@hackos/shared/campaign-templates";
import {
  CAMPAIGN_PIECE_TEXT_MAX_LENGTH,
  type CampaignPieceContent,
  type CampaignRenderProblem,
} from "@hackos/shared/campaigns";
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
import { Textarea } from "@/components/ui/textarea";
import { fieldName, problemText, valueName } from "@/lib/campaign-template-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TextLength } from "../../text-length";
import { type PieceInput, pieceInputId } from "./use-piece-draft";

/** The longest text that fits in one line of the form. */
const ONE_LINE = 60;
/** A Radix item cannot hold an empty value. */
const CLEAR_VALUE = "__clear__";

export function PieceTextField({
  input,
  template,
  content,
  problem,
  readOnly,
  onChange,
}: {
  input: PieceInput;
  template: CampaignTemplateSpec;
  content: CampaignPieceContent;
  problem?: CampaignRenderProblem;
  readOnly: boolean;
  onChange: (value: string | null) => void;
}) {
  const { t } = useLocale();
  const { language, name } = input;
  const id = pieceInputId(input);
  const value = content[language]?.fields[name] ?? "";
  const required = template.requiredFields.includes(name);
  const values = template.fieldValues?.[name];
  const max = template.fieldMaxLength?.[name] ?? CAMPAIGN_FIELD_MAX_LENGTH;
  const isNumber = template.fieldMaxNumber?.[name] !== undefined;
  const isFreeText = !values && !isNumber;
  const over = isFreeText ? Math.max(0, value.length - max) : 0;
  const isLong = isFreeText && max > ONE_LINE;
  const shared = {
    id,
    "aria-required": required || undefined,
    "aria-invalid": Boolean(problem) || over > 0 || undefined,
    "aria-describedby": `${id}-note`,
  };
  const text = {
    ...shared,
    autoComplete: "off",
    maxLength: CAMPAIGN_PIECE_TEXT_MAX_LENGTH,
    inputMode: isNumber ? ("numeric" as const) : undefined,
    readOnly,
    value,
    placeholder: required ? campaignTemplateExample(template.id, language)[name] : undefined,
  };
  return (
    <div className={cn("grid min-w-0 gap-2", (required || isLong) && "sm:col-span-2")}>
      <Label htmlFor={id} required={required}>
        {fieldName(name, t)}
      </Label>
      {values ? (
        <Select
          value={value}
          disabled={readOnly}
          onValueChange={(next) => onChange(next === CLEAR_VALUE ? null : next)}
        >
          <SelectTrigger {...shared} className="w-full">
            <SelectValue placeholder={t("notSet")} />
          </SelectTrigger>
          <SelectContent>
            {!required && value !== "" && (
              <SelectItem value={CLEAR_VALUE} className="text-muted-foreground">
                {t("notSet")}
              </SelectItem>
            )}
            {values.map((option) => (
              <SelectItem key={option} value={option}>
                {valueName(template.id, name, option, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : !isLong ? (
        <Input {...text} onChange={(event) => onChange(event.target.value)} />
      ) : (
        // It wraps to be read whole, but only a piece laid out by hand draws the lines apart.
        <Textarea
          {...text}
          rows={2}
          onChange={(event) =>
            onChange(
              template.id === CAMPAIGN_DESIGN_TEMPLATE
                ? event.target.value
                : event.target.value.replace(/\n\s*/g, " "),
            )
          }
        />
      )}
      <div id={`${id}-note`} className="grid gap-1 type-meta">
        {problem && <FieldError className="pb-0">{problemText(problem, t)}</FieldError>}
        {isFreeText && <TextLength length={value.length} max={max} />}
        {value.trim() === "" && <OtherLanguages input={input} content={content} />}
      </div>
    </div>
  );
}

/** What this language lacks and another has, to translate it without changing tab. */
function OtherLanguages({
  input: { language, name },
  content,
}: {
  input: PieceInput;
  content: CampaignPieceContent;
}) {
  const other = LANGS.find((lang) => lang !== language && content[lang]?.fields[name]?.trim());
  if (!other) return null;
  return (
    <p className="wrap-anywhere">
      {languageName(other)}: <span lang={other}>{content[other]?.fields[name]}</span>
    </p>
  );
}
