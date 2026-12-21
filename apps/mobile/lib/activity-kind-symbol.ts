import { activityKind, toActivityKind } from "@hackos/shared/activity-kinds";
import type { SymbolViewProps } from "@/components/symbol";

/**
 * Unknown categories (older rows, retired kinds) get `fallback`. The shared package types `symbol`
 * as a string, hence the cast.
 */
export function activityKindSymbol(
  category: string | null | undefined,
  fallback: SymbolViewProps["name"] = "sparkles",
): SymbolViewProps["name"] {
  const kind = toActivityKind(category);
  return kind ? (activityKind(kind).symbol as SymbolViewProps["name"]) : fallback;
}
