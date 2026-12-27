"use client";

import { type I18nText, type Question, questionnaireSchema } from "@hackos/shared/questions";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/csr/GraduationCap";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { hasI18nText } from "@/lib/application-field-serialize";
import { type Prize, trimmedI18n } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { openJudgingDemo } from "@/lib/judging-demo-form";
import { toast } from "@/lib/toast";

export function normalizeQuestions(questions: Question[]): Question[] {
  return questionnaireSchema.parse(
    questions.map((question) => {
      if (!hasI18nText(question.label))
        throw new Error(`Question "${question.key || "untitled"}" needs a label.`);
      const normalized = {
        ...question,
        label: trimmedI18n(question.label),
        description: hasI18nText(question.description)
          ? trimmedI18n(question.description)
          : undefined,
      };
      if (normalized.kind === "single_choice" || normalized.kind === "multi_choice") {
        return {
          ...normalized,
          options: normalized.options.map((option) => ({
            value: option.value.trim(),
            label: trimmedI18n(requireOptionLabel(question.key, option.label)),
          })),
        };
      }
      return normalized;
    }),
  );
}

function requireOptionLabel(questionKey: string, label: I18nText): I18nText {
  if (!hasI18nText(label)) throw new Error(`An option in "${questionKey}" needs a label.`);
  return label;
}

export function normalizePrizes(prizes: Prize[]): Prize[] {
  return prizes
    .map((prize) => ({ name: prize.name.trim(), link: prize.link?.trim() || null }))
    .filter((prize) => prize.name.length > 0);
}

export function PrizeBuilder({
  value,
  onChange,
}: {
  value: Prize[];
  onChange: (value: Prize[]) => void;
}) {
  const { t } = useLocale();
  const add = () => onChange([...value, { name: "", link: null }]);
  const update = (index: number, patch: Partial<Prize>) =>
    onChange(value.map((prize, i) => (i === index ? { ...prize, ...patch } : prize)));
  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

  return (
    <div className="space-y-2">
      {value.map((prize, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: prizes have no id and every input is controlled.
        <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
          <Input
            value={prize.name}
            placeholder={t("prizeNameLabel")}
            aria-label={t("prizeAriaName", { index: index + 1 })}
            onChange={(event) => update(index, { name: event.target.value })}
          />
          <Input
            value={prize.link ?? ""}
            type="url"
            placeholder={t("prizeLinkLabel")}
            aria-label={t("prizeAriaLink", { index: index + 1 })}
            onChange={(event) => update(index, { link: event.target.value })}
          />
          <IconButton
            variant="ghost"
            label={t("removePrizeAria", { index: index + 1 })}
            onClick={() => remove(index)}
          >
            <TrashIcon aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={add}>
        <PlusIcon aria-hidden="true" className="size-4" />
        {value.length === 0 ? t("addPrize") : t("addAnotherPrize")}
      </Button>
    </div>
  );
}

/** H39, H44 */
export function TryJudgingForm({ title, questions }: { title?: string; questions: Question[] }) {
  const { t } = useLocale();

  function open() {
    let normalized: Question[];
    try {
      normalized = normalizeQuestions(questions);
    } catch {
      toast.error(t("checkBuilderFields"), t("judgingDemoTryForm"));
      return;
    }
    if (!openJudgingDemo({ title: title?.trim() || undefined, questions: normalized }))
      toast.error(t("judgingDemoBlocked"), t("judgingDemoTryForm"));
  }

  return (
    <Button type="button" variant="outline" onClick={open}>
      <GraduationCapIcon aria-hidden="true" className="size-4" />
      {t("judgingDemoTryForm")}
    </Button>
  );
}
