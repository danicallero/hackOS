"use client";

import type { StatisticsParticipantStatus } from "@hackos/shared/statistics";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatisticsScopeFilterMenu } from "@/components/statistics/statistics-scope-filter-menu";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { LinkButton } from "@/components/ui/link-button";
import { Surface } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

interface StatisticsScope {
  key: string;
  kind: "application" | "role";
  name: string;
}

export function StatisticsExportPanel({
  trigger,
  open,
  onOpenChange,
}: {
  trigger?: ReactNode | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const [scopes, setScopes] = useState<StatisticsScope[]>([]);
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [participantStatusesByApplication, setParticipantStatusesByApplication] = useState<
    Record<string, StatisticsParticipantStatus[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [scopeMissing, setScopeMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<{ scopes: StatisticsScope[] }>("/api/statistics/scopes");
      setScopes(response.scopes);
      setSelectedScopes((current) => {
        const available = new Set(response.scopes.map((scope) => scope.key));
        const retained = current.filter((key) => available.has(key));
        return retained.length > 0 || current.length > 0
          ? retained
          : response.scopes.map((scope) => scope.key);
      });
    } catch (loadError) {
      setError(apiErrorText(loadError, t, t("statisticsExportLoadFailed")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedApplicationScopes = scopes.filter(
    (scope) => scope.kind === "application" && selectedScopes.includes(scope.key),
  );
  const exportParams = new URLSearchParams({ scopes: selectedScopes.join(",") });
  if (selectedApplicationScopes.length > 0) {
    exportParams.set(
      "participant_filters",
      JSON.stringify(
        Object.fromEntries(
          selectedApplicationScopes.map((scope) => [
            scope.key,
            participantStatusesByApplication[scope.key] ?? ["confirmed"],
          ]),
        ),
      ),
    );
  }
  const href = `${API_URL}/api/exports/statistics.csv?${exportParams.toString()}`;

  return (
    <SidePanelEditor
      icon={ChartBarIcon}
      open={open}
      onOpenChange={onOpenChange}
      trigger={
        trigger === null
          ? undefined
          : (trigger ?? (
              <Button variant="outline">
                <DownloadSimpleIcon aria-hidden="true" />
                {t("export")}
              </Button>
            ))
      }
      title={t("statisticsExportTitle")}
      footer={
        selectedScopes.length > 0 ? (
          <LinkButton disabled={loading} href={href}>
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </LinkButton>
        ) : (
          <Button disabled={loading} onClick={() => setScopeMissing(true)}>
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </Button>
        )
      }
    >
      {error && <ContextualError title={t("statisticsExportLoadFailed")} message={error} />}
      <section className="space-y-3" aria-labelledby="statistics-export-scope-heading">
        <div className="flex items-center justify-between gap-3">
          <h3 id="statistics-export-scope-heading" className="type-label">
            {t("selectStatisticsScopes")}
          </h3>
        </div>
        {scopes.length > 0 && (
          <Surface padding="compact" className="relative max-h-52 overflow-y-auto">
            <StatisticsScopeFilterMenu
              scopes={scopes}
              selectedScopeKeys={selectedScopes}
              participantStatusesByApplication={participantStatusesByApplication}
              onScopeChange={setSelectedScopes}
              onParticipantStatusesChange={(scopeKey, statuses) =>
                setParticipantStatusesByApplication((current) => ({
                  ...current,
                  [scopeKey]: statuses,
                }))
              }
              className="w-full items-start"
              chipsClassName="flex flex-wrap gap-2"
            />
          </Surface>
        )}
        <p className="type-meta" role="status" aria-live="polite">
          {t("statisticsScopesSelected", { count: selectedScopes.length })}
        </p>
        {scopeMissing && selectedScopes.length === 0 && (
          <FieldError>{t("statisticsScopeRequired")}</FieldError>
        )}
      </section>
    </SidePanelEditor>
  );
}
