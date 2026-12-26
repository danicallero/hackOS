"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { GavelIcon } from "@phosphor-icons/react/dist/csr/Gavel";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import { API_URL } from "@/lib/env";
import type { Translate } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

function errorMessage(error: unknown, t: Translate, fallback: string): string {
  return apiErrorText(error, t, fallback);
}

function ExportRow({ name, hint, href }: { name: string; hint?: string; href: string }) {
  const { t } = useLocale();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="type-label">{name}</span>
        {hint && <p className="text-muted-foreground text-sm">{hint}</p>}
      </div>
      <LinkButton variant="outline" aria-label={t("exportNamed", { name })} href={href}>
        <DownloadSimpleIcon aria-hidden="true" />
        {t("export")}
      </LinkButton>
    </div>
  );
}

export function JudgingExportPanel({ trigger }: { trigger?: ReactNode }) {
  const { t, language } = useLocale();
  const { can } = useSessionContext();
  // The same grants as the server: judging a challenge opens only that challenge's files.
  const canExportAll = can(CAPABILITIES.QUEUE_ADMIN) || can(CAPABILITIES.PROJECTS_READ);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [selectedChallenge, setSelectedChallenge] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<{ challenges: Challenge[] }>("/api/challenges");
      setChallenges(response.challenges);
      setSelectedChallenge((current) => current || String(response.challenges[0]?.id ?? ""));
    } catch (loadError) {
      setError(errorMessage(loadError, t, t("judgingExportLoadFailed")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const challengeId = Number(selectedChallenge);

  return (
    <SidePanelEditor
      trigger={
        trigger ?? (
          <Button variant="outline">
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </Button>
        )
      }
      title={t("judgingExportTitle")}
      icon={GavelIcon}
    >
      <div className="space-y-4">
        {canExportAll && (
          <div className="border-b border-border pb-4">
            <ExportRow
              name={t("allJudgingQueues")}
              hint={t("allJudgingQueuesHint")}
              href={`${API_URL}/api/queue/export/queues.csv`}
            />
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => void load()} loading={loading}>
            <ArrowsClockwiseIcon aria-hidden="true" />
            {t("refreshChallenges")}
          </Button>
        </div>
        {error && <ContextualError title={t("judgingExportLoadFailed")} message={error} />}
        <div className="space-y-2">
          <label htmlFor="judging-export-challenge" className="type-label">
            {t("selectChallengeToExport")}
          </label>
          <EntityCombobox
            id="judging-export-challenge"
            options={challenges}
            value={selectedChallenge}
            onChange={setSelectedChallenge}
            getId={(challenge) => challenge.id}
            getLabel={(challenge) => textForDisplay(challenge.title, language)}
            disabled={loading || challenges.length === 0}
            placeholder={t("selectChallengeToExport")}
            searchPlaceholder={t("searchChallenges")}
            emptyText={t("noChallengesToExport")}
          />
        </div>
        <div className="space-y-3 border-t border-border pt-4">
          {challengeId > 0 && (
            <>
              <ExportRow
                name={t("judgingQueue")}
                href={`${API_URL}/api/queue/challenges/${challengeId}/export/queue.csv`}
              />
              <ExportRow
                name={t("judgingEvaluations")}
                href={`${API_URL}/api/queue/challenges/${challengeId}/export/evaluations.csv`}
              />
            </>
          )}
        </div>
      </div>
    </SidePanelEditor>
  );
}
