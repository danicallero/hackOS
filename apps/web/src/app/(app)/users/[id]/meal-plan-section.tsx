"use client";

// #933: a sponsor representative's meal plan on the staff profile. Readable
// with users:read, editable with meal-plans:manage (audited server-side).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { pickText, useLocale } from "@/lib/i18n";
import type { MealPlan, MealPlanMeal } from "@/lib/meal-plan";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";

export function MealPlanSection({ userId }: { userId: number }) {
  const { t, language } = useLocale();
  const canManage = useCan(CAPABILITIES.MEAL_PLANS_MANAGE);
  const {
    data: plan,
    error,
    reload,
    mutate,
  } = useServerResource(["users", userId, "meal-plan"], (signal) =>
    api.get<MealPlan>(`/api/users/${userId}/meal-plan`, { signal }),
  );
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_MEAL_PLAN_UPDATED, EVENTS.DOMAIN_CHANGED],
    reload,
  );
  // Only explicit answers: an unanswered meal stays absent until staff tick
  // it, so saving never turns "no answer" into "not attending".
  const [edits, setEdits] = useState<{ userId: number; meals: Record<number, boolean> }>();
  const draft = edits?.userId === userId ? edits.meals : {};
  const [saving, setSaving] = useState(false);

  if (error && !plan && apiErrorReason(error) !== "meal_plan_not_eligible") {
    return (
      <SectionCard variant="plain" title={t("meals")}>
        <ContextualError message={t("couldNotLoadUserMealPlan")} onRetry={reload} />
      </SectionCard>
    );
  }
  if (!plan || plan.meals.length === 0) return null;

  const editable = (meal: MealPlanMeal) => canManage && !meal.locked;
  const edited = plan.meals.filter(
    (m) => editable(m) && m.activityId in draft && draft[m.activityId] !== m.attending,
  );
  const dirty = edited.length > 0;

  async function save() {
    if (!plan) return;
    setSaving(true);
    try {
      const next = await api.put<MealPlan>(`/api/users/${userId}/meal-plan`, {
        meals: edited.map((m) => ({ activityId: m.activityId, attending: draft[m.activityId] })),
      });
      mutate(next);
      setEdits(undefined);
      toast.success(t("mealPlanSaved"), { compactTitle: t("toastSaveUserMealPlan") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveUserMealPlan")), t("toastSaveUserMealPlan"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard
      variant="plain"
      title={t("meals")}
      footer={
        canManage ? (
          <Button onClick={() => void save()} disabled={!dirty || saving} loading={saving}>
            {t("saveChanges")}
          </Button>
        ) : undefined
      }
    >
      <ul className="divide-y divide-border/60">
        {plan.meals.map((meal) => {
          const id = `meal-plan-${meal.activityId}`;
          return (
            <li key={meal.activityId} className="flex items-center gap-3 py-2">
              <Checkbox
                id={id}
                checked={(draft[meal.activityId] ?? meal.attending) === true}
                disabled={!editable(meal)}
                onCheckedChange={(checked) =>
                  setEdits({ userId, meals: { ...draft, [meal.activityId]: checked === true } })
                }
              />
              <label htmlFor={id} className="min-w-0 flex-1 text-sm">
                {pickText(meal.nameI18n, language) || meal.name}
                <span className="ml-2 text-muted-foreground tabular-nums">
                  {formatEventDate(meal.startsAt, language, "dateTime")}
                </span>
              </label>
              {!(meal.activityId in draft) && meal.attending === null ? (
                <StatusBadge tone="neutral">{t("columnUnanswered")}</StatusBadge>
              ) : null}
              {meal.locked ? <StatusBadge tone="neutral">{t("mealPlanClosed")}</StatusBadge> : null}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
