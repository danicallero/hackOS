import { activityKind, toActivityKind } from "@hackos/shared/activity-kinds";
import type { SymbolName } from "@/lib/symbol-names";

/**
 * Unknown categories (older rows, retired kinds) get `fallback`. The shared package types `symbol`
 * as a string, hence the cast.
 */
export function activityKindSymbol(
  category: string | null | undefined,
  fallback: SymbolName = "sparkles",
): SymbolName {
  const kind = toActivityKind(category);
  return kind ? (activityKind(kind).symbol as SymbolName) : fallback;
}
