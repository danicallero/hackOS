import type { I18nText, Question } from "@hackos/shared/questions";
import { JudgingPanelBuilder, TryJudgingForm } from "@/components/common/questionnaire-builder";
import { useLocale } from "@/lib/i18n";
import { EditorSection } from "./editor-section";

/** A challenge's judging form, new or existing (H44). */
export function JudgingPanelSection({
  title,
  questions,
  onChange,
}: {
  title: I18nText;
  questions: Question[];
  onChange: (questions: Question[]) => void;
}) {
  const { t, language } = useLocale();

  return (
    <EditorSection
      title={t("judgingPanel")}
      hint={t("hintJudgingPanel")}
      action={<TryJudgingForm title={title[language]?.trim() || title.en} questions={questions} />}
    >
      <JudgingPanelBuilder value={questions} onChange={onChange} />
    </EditorSection>
  );
}
