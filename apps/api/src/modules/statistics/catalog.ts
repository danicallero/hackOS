/** H27: panels are independent of any application form, so scopes can share them. */

export type StatisticsScopeKind = "application" | "role";

export type StatisticsPanelDataKind = "metrics" | "series" | "distribution";

export interface StatisticsPanelDefinition {
  key: string;
  dataKind: StatisticsPanelDataKind;
  supportedScopeKinds: readonly StatisticsScopeKind[];
  supportsMultipleScopes: boolean;
  supportsAggregation: boolean;
}

export const STATISTICS_BASE_PANEL_KEYS = [
  "overview",
  "applications-over-time",
  "confirmations-over-time",
  "applications-by-hour",
  "applications-by-day-of-week",
  "shirt-sizes",
  "food-intolerances",
] as const;

export const STATISTICS_PANEL_CATALOG: readonly StatisticsPanelDefinition[] = [
  {
    key: "overview",
    dataKind: "metrics",
    supportedScopeKinds: ["application"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
  {
    key: "applications-over-time",
    dataKind: "series",
    supportedScopeKinds: ["application"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
  {
    key: "confirmations-over-time",
    dataKind: "series",
    supportedScopeKinds: ["application"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
  {
    key: "applications-by-hour",
    dataKind: "series",
    supportedScopeKinds: ["application"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
  {
    key: "applications-by-day-of-week",
    dataKind: "series",
    supportedScopeKinds: ["application"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
  {
    key: "shirt-sizes",
    dataKind: "distribution",
    supportedScopeKinds: ["application", "role"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
  {
    key: "food-intolerances",
    dataKind: "distribution",
    supportedScopeKinds: ["application", "role"],
    supportsMultipleScopes: true,
    supportsAggregation: true,
  },
];

/**
 * Form-question panels need the form's options, so role scopes only get datasets meaningful for
 * every user.
 */
export const ROLE_SCOPE_PANEL_KEYS = ["shirt-sizes", "food-intolerances"] as const;

export function panelDefinition(key: string): StatisticsPanelDefinition | undefined {
  return STATISTICS_PANEL_CATALOG.find((panel) => panel.key === key);
}

export function isCompatibleStatisticsPanel(
  key: string,
  scopeKinds: StatisticsScopeKind[],
): boolean {
  if (scopeKinds.length === 0) return false;
  if (key.startsWith("field:")) return scopeKinds.every((kind) => kind === "application");
  const definition = panelDefinition(key);
  return Boolean(
    definition && scopeKinds.some((kind) => definition.supportedScopeKinds.includes(kind)),
  );
}
