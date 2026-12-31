import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { DietaryFields } from "@/components/dietary-fields";
import { RequestFeedback } from "@/components/RequestFeedback";
import { StepNavigationRow } from "@/components/step-navigation-row";
import { WashPage } from "@/components/wash-page";
import { apiErrorText } from "@/lib/api-error-reason";
import {
  type DietaryDraft,
  dietaryDraftFromMe,
  isDietaryAnswered,
  sameDietaryDraft,
  saveDietary,
} from "@/lib/dietary";
import { showError } from "@/lib/error-toast";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";

/** H7, #933 */
export default function DietaryScreen() {
  const { t } = useLocale();
  const router = useRouter();
  const { me, offline, refetch, loading, error } = useMeContext();
  const catalog = useFoodIntolerances();
  const [dietary, setDietary] = useState<DietaryDraft | null>(() =>
    me ? dietaryDraftFromMe(me) : null,
  );
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (me && !dietary) setDietary(dietaryDraftFromMe(me));
  }, [me, dietary]);
  const locked = Boolean(me?.dietaryLocked);
  const changed =
    me !== null && dietary !== null && !sameDietaryDraft(dietary, dietaryDraftFromMe(me));

  async function save() {
    if (saving || offline || !dietary) return;
    setSaving(true);
    try {
      await saveDietary(dietary);
      void haptic("success");
      await refetch();
      router.back();
    } catch (cause) {
      showError(apiErrorText(cause, t, t("dietarySaveError")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <WashPage
      wash="meal"
      symbol="fork.knife"
      title={t("accountFoodIntolerances")}
      lead={t(locked ? "onboardingDietaryReviewHelp" : "dietaryDataHandlingNote")}
      dock={
        changed && !locked ? (
          <StepNavigationRow
            primary={{
              label: t("save"),
              busy: saving,
              disabled: Boolean(offline) || !isDietaryAnswered(dietary),
              onPress: () => void save(),
            }}
          />
        ) : null
      }
    >
      {!dietary ? (
        <RequestFeedback loading={loading} error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          {catalog.error ? (
            <RequestFeedback error={catalog.error} onRetry={() => void catalog.reload()} />
          ) : null}
          <DietaryFields
            dietary={dietary}
            setDietary={setDietary}
            intolerances={catalog.intolerances}
            disabled={locked || Boolean(offline) || saving}
            showTitle={false}
          />
        </>
      )}
    </WashPage>
  );
}
