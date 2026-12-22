import type { I18nText } from "./i18n";

// #933
export interface MealPlanMeal {
  activityId: number;
  name: string;
  nameI18n: I18nText | null;
  startsAt: string;
  endsAt: string;
  location: string | null;
  attending: boolean | null;
  locked: boolean;
}

export interface MealPlan {
  confirmedAt: string | null;
  cutoffHours: number;
  meals: MealPlanMeal[];
}
