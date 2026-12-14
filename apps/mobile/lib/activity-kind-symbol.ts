import { activityKind, toActivityKind } from "@hackos/shared/activity-kinds";
import type { SymbolViewProps } from "@/components/symbol";

/**
 * SF Symbol for a schedule item's category (Android aliases live in
 * components/symbol.tsx, where the registry's symbols are mandatory at
 * compile time). Categories this build doesn't know — older rows, retired
 * kinds — get `fallback`. The cast is unavoidable: expo-symbols' name union
 * isn't referenceable from the shared package.
 */
export function activityKindSymbol(
  category: string | null | undefined,
  fallback: SymbolViewProps["name"] = "sparkles",
): SymbolViewProps["name"] {
  const kind = toActivityKind(category);
  return kind ? (activityKind(kind).symbol as SymbolViewProps["name"]) : fallback;
}
