import type { I18nText } from "@hackos/shared/questions";
import { TranslateButton } from "@/components/common/translation-review";
import { JudgingFormEditor } from "@/components/forms/judging-form-editor";
import { TryJudgingForm } from "@/components/forms/questionnaire-builder";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { JudgingForm } from "@/lib/judging-form";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";
import { EditorSection } from "./editor-section";

/** H44 */
export function JudgingPanelSection({
  title,
  form,
  started,
  onChange,
}: {
  title: I18nText;
  form: JudgingForm;
  started: boolean;
  onChange: (form: JudgingForm) => void;
}) {
  const { t, language } = useLocale();
  const { questions, scoring } = form;

  return (
    <EditorSection
      title={t("judgingPanel")}
      action={
        questions.length > 0 &&
        scoring !== "none" && (
          <>
            {!started && (
              <TranslateButton
                texts={reviewTextsOf(questions, t)}
                onApply={(approved) =>
                  onChange({ scoring, questions: applyReviewedTexts(questions, approved) })
                }
              />
            )}
            <TryJudgingForm title={textForDisplay(title, language)} questions={questions} />
          </>
        )
      }
    >
      <JudgingFormEditor value={form} onChange={onChange} started={started} />
    </EditorSection>
  );
}
