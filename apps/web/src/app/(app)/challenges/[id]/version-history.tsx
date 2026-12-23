"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { useMemo, useState } from "react";
import {
  type VersionHistoryEntry,
  VersionHistoryPanel,
} from "@/components/common/version-history-panel";
import { IconButton } from "@/components/ui/icon-button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";

export interface VersionSnapshot {
  title: unknown;
  title_i18n?: unknown;
  description: unknown;
  description_i18n?: unknown;
  criteria: unknown;
  criteria_i18n?: unknown;
  prizes: unknown;
  judging_panel_criteria: unknown;
  target_seconds_per_team?: number;
  max_in_waiting_area?: number;
  available_from: string | null;
  [key: string]: unknown;
}

interface Version {
  id: number;
  editor_id: number | null;
  snapshot: VersionSnapshot;
  created_at: string;
  name: string | null;
  surname: string | null;
  restorable: boolean;
}

const FIELD_LABELS: Record<string, MessageKey> = {
  title: "versionFieldTitle",
  description: "versionFieldDescription",
  criteria: "versionFieldCriteria",
  prizes: "versionFieldPrizes",
  observations: "challengeObservations",
  judging_panel_criteria: "versionFieldJudgingPanel",
  target_seconds_per_team: "versionFieldTiming",
  max_in_waiting_area: "versionFieldWaitingAreaCap",
  available_from: "versionFieldReveal",
};

function displayField(key: string, value: unknown, language: "en" | "es" | "gl"): string {
  if (key === "prizes") {
    const prizes = value as { name?: unknown }[] | null;
    return (
      prizes?.map((prize) => (typeof prize?.name === "string" ? prize.name : "?")).join(", ") || ""
    );
  }
  if (key === "judging_panel_criteria") {
    const questions = value as { key?: unknown; label?: unknown }[] | null;
    return (
      questions
        ?.map(
          (question) =>
            textForDisplay(question?.label as never, language) ||
            (typeof question?.key === "string" ? question.key : "?"),
        )
        .join(", ") || ""
    );
  }
  if (key === "target_seconds_per_team") return value == null ? "" : String(value);
  if (key === "max_in_waiting_area") return value == null ? "" : String(value);
  if (key === "available_from")
    return typeof value === "string" ? formatEventDate(value, language, "dateTime") : "";
  return textForDisplay(value as never, language) || "";
}

export function changedFields(
  current: VersionSnapshot,
  previous: VersionSnapshot | null,
): string[] {
  if (!previous) return [];
  return Object.keys(FIELD_LABELS).filter((key) => {
    const i18nKey =
      key === "title" || key === "description" || key === "criteria" ? `${key}_i18n` : null;
    return (
      JSON.stringify(current[key]) !== JSON.stringify(previous[key]) ||
      (i18nKey !== null && JSON.stringify(current[i18nKey]) !== JSON.stringify(previous[i18nKey]))
    );
  });
}

export function fieldValueForDisplay(
  key: keyof VersionSnapshot,
  value: unknown,
  language: "en" | "es" | "gl",
): string {
  return displayField(String(key), value, language);
}

export function VersionHistory({
  challengeId,
  challengeName,
  onRestored,
}: {
  challengeId: number;
  challengeName: string;
  onRestored: () => void | Promise<void>;
}) {
  const { t, language } = useLocale();
  // The button is on the challenge's first tab; most visits never open it.
  const [opened, setOpened] = useState(false);
  const { data, error, refetch } = useLiveQuery(
    () => api.get<{ versions: Version[] }>(`/api/challenges/${challengeId}/versions`),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["challenge", challengeId, "versions"], enabled: opened },
  );
  const entries = useMemo<VersionHistoryEntry[] | null>(() => {
    if (!data) return null;
    return data.versions.map((version, index) => {
      const previous = data.versions[index + 1] ?? null;
      const keys = previous
        ? changedFields(version.snapshot, previous.snapshot)
        : Object.keys(FIELD_LABELS);
      return {
        id: version.id,
        title:
          textForDisplay(version.snapshot.title_i18n as never, language) ||
          textForDisplay(version.snapshot.title as never, language) ||
          t("untitledChallenge"),
        createdAt: version.created_at,
        author: [version.name, version.surname].filter(Boolean).join(" ").trim() || null,
        initial: index === data.versions.length - 1,
        restorable: version.restorable,
        changes: keys.map((key) => {
          const label = t(FIELD_LABELS[key]);
          const previousKey =
            key === "title" || key === "description" || key === "criteria" ? `${key}_i18n` : key;
          return {
            field: label,
            before: fieldValueForDisplay(
              key as keyof VersionSnapshot,
              previous?.snapshot[previousKey] ?? previous?.snapshot[key],
              language,
            ),
            after: fieldValueForDisplay(
              key as keyof VersionSnapshot,
              version.snapshot[previousKey] ?? version.snapshot[key],
              language,
            ),
          };
        }),
      };
    });
  }, [data, language, t]);

  return (
    <VersionHistoryPanel
      entries={entries}
      loading={entries === null && !error}
      error={error ? apiErrorText(error, t, t("couldNotLoadVersions")) : undefined}
      onRetry={() => refetch()}
      description={t("restoreChallengeVersionDesc")}
      restoreWarning={t("restoreChallengeUnsavedDesc")}
      recordName={challengeName}
      trigger={
        <IconButton label={t("versionHistory")} variant="outline" onClick={() => setOpened(true)}>
          <ClockCounterClockwiseIcon aria-hidden="true" />
        </IconButton>
      }
      onRestore={async (entry, idempotencyKey) => {
        try {
          await api.post(
            `/api/challenges/${challengeId}/versions/${entry.id}/restore`,
            {},
            {
              headers: { "Idempotency-Key": idempotencyKey },
            },
          );
          await Promise.all([refetch(), onRestored()]);
        } catch (reason) {
          throw new Error(apiErrorText(reason, t, t("couldNotRestoreVersion")));
        }
      }}
    />
  );
}
