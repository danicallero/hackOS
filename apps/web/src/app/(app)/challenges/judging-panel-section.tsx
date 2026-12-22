import type { I18nText, Question } from "@hackos/shared/questions";
import { TranslateButton } from "@/components/common/translation-review";
import { JudgingPanelBuilder, TryJudgingForm } from "@/components/forms/questionnaire-builder";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";
import { EditorSection } from "./editor-section";

/** H44 */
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
      action={
        <>
          <TranslateButton
            texts={reviewTextsOf(questions, t)}
            onApply={(approved) => onChange(applyReviewedTexts(questions, approved))}
          />
          <TryJudgingForm title={textForDisplay(title, language)} questions={questions} />
        </>
      }
    >
      <JudgingPanelBuilder value={questions} onChange={onChange} />
    </EditorSection>
  );
}
