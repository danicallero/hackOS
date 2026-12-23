"use client";

// #933. The API audits edits.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { InlineSelectCell } from "@/components/common/editable-cells";
import { LoadFailure } from "@/components/common/load-failure";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useSavedToast } from "@/hooks/use-saved-toast";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { pickText, useLocale } from "@/lib/i18n";
import type { MealPlan, MealPlanMeal } from "@/lib/meal-plan";
import { useCan } from "@/lib/session";
import { formatUserDate } from "./shared";

const GRID = "meal-plan";
const ANSWERS = ["yes", "no"] as const;

export function MealPlanSection({ userId }: { userId: number }) {
  const { t, language } = useLocale();
  const canManage = useCan(CAPABILITIES.MEAL_PLANS_MANAGE);
  const savedToast = useSavedToast({ single: true });
  const {
    data: plan,
    error,
    reload,
    refresh,
    mutate,
  } = useServerResource(["users", userId, "meal-plan"], (signal) =>
    api.get<MealPlan>(`/api/users/${userId}/meal-plan`, { signal }),
  );
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_MEAL_PLAN_UPDATED, EVENTS.DOMAIN_CHANGED],
    refresh,
  );

  if (error && !plan) {
    if (apiErrorReason(error) === "meal_plan_not_eligible") return null;
    return (
      <PageSection prominent title={t("mealPlanTitle")}>
        <LoadFailure title={t("couldNotLoadUserMealPlan")} error={error} onRetry={reload} />
      </PageSection>
    );
  }
  if (!plan)
    return (
      <SkeletonRegion>
        <SkeletonSection prominent>
          <SkeletonRows rows={3} compact />
        </SkeletonSection>
      </SkeletonRegion>
    );
  if (plan.meals.length === 0) return null;

  const mealName = (meal: MealPlanMeal) => pickText(meal.nameI18n, language) || meal.name;
  const answerLabel = (attending: boolean) =>
    attending ? t("mealWillAttend") : t("mealWillNotAttend");

  // Only the meal that changed is sent, so the ones without an answer keep having none.
  async function save(meal: MealPlanMeal, attending: boolean) {
    try {
      mutate(
        await api.put<MealPlan>(`/api/users/${userId}/meal-plan`, {
          meals: [{ activityId: meal.activityId, attending }],
        }),
      );
    } catch (err) {
      void refresh();
      throw err;
    }
  }

  const answer = (meal: MealPlanMeal) => {
    if (!canManage || meal.locked)
      return (
        <span className="flex flex-wrap items-center gap-x-3">
          {meal.attending === null ? (
            <span className="text-muted-foreground">{t("columnUnanswered")}</span>
          ) : (
            <span>{answerLabel(meal.attending)}</span>
          )}
          {canManage && <StatusBadge>{t("mealPlanClosed")}</StatusBadge>}
        </span>
      );
    const previous = meal.attending;
    return (
      <InlineSelectCell
        grid={GRID}
        framed
        required
        fieldLabel={mealName(meal)}
        value={previous === null ? null : previous ? "yes" : "no"}
        options={[...ANSWERS]}
        labelForOption={(value) => answerLabel(value === "yes")}
        emptyLabel={t("columnUnanswered")}
        errorMessage={t("couldNotSaveUserMealPlan")}
        errorTitle={t("toastSaveUserMealPlan")}
        onSave={async (next) => {
          await save(meal, next === "yes");
          savedToast(mealName(meal), previous === null ? undefined : () => save(meal, previous));
          return true;
        }}
      />
    );
  };

  return (
    <PageSection prominent title={t("mealPlanTitle")}>
      <RowList>
        {plan.meals.map((meal) => (
          <PageRow
            key={meal.activityId}
            href={null}
            title={mealName(meal)}
            subtitle={formatUserDate(meal.startsAt, language)}
            actions={<div className="w-36 text-sm sm:w-48">{answer(meal)}</div>}
          />
        ))}
      </RowList>
    </PageSection>
  );
}
