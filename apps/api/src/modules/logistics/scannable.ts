import { isMealActivityKind, MEAL_ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";

/** H25, H26 */

/** `categoriesParam` is the placeholder bound to `scannableCategoriesParam()`. */
export function scannableActivitySql(alias = "a", categoriesParam = 1): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) throw new Error(`Invalid SQL alias: ${alias}`);
  return `(${alias}.category = ANY($${categoriesParam}::text[]) OR ${alias}.requires_scan = true)`;
}

export function scannableCategoriesParam(): string[] {
  return [...MEAL_ACTIVITY_KINDS];
}

export function isScannableActivity(activity: {
  category: string;
  requires_scan: boolean;
}): boolean {
  return isMealActivityKind(activity.category) || Boolean(activity.requires_scan);
}
