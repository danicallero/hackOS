"use client";

import {
  STATISTICS_PARTICIPANT_STATUSES,
  type StatisticsParticipantStatus,
} from "@hackos/shared/statistics";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { TicketIcon } from "@phosphor-icons/react/dist/csr/Ticket";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { useLocale } from "@/lib/i18n";
import type { DataPhase, StatisticsScope } from "./model";

const STATUS_LABELS = {
  confirmed: "statisticsParticipantConfirmed",
  accepted_internal: "statisticsAcceptedInternal",
  accepted: "statisticsAcceptedSent",
} as const;

export function StatisticsToolbar({
  activePhase,
  scopes,
  selectedScopeKeys,
  participantStatusesByApplication,
  onScopeChange,
  onParticipantStatusesChange,
}: {
  activePhase: DataPhase;
  scopes: StatisticsScope[];
  selectedScopeKeys: string[];
  participantStatusesByApplication: Record<string, StatisticsParticipantStatus[]>;
  onScopeChange: (keys: string[]) => void;
  onParticipantStatusesChange: (scopeKey: string, statuses: StatisticsParticipantStatus[]) => void;
}) {
  const { t } = useLocale();
  // The live figures of "during" take no scope filter.
  if (activePhase === "during" || scopes.length === 0) return null;

  const applications = scopes.filter((scope) => scope.kind === "application");
  const roles = scopes.filter((scope) => scope.kind === "role");
  const selected = applications.filter((scope) => selectedScopeKeys.includes(scope.key));

  const scopeFilter = (
    id: string,
    label: string,
    icon: FilterDefinition["icon"],
    group: StatisticsScope[],
  ): FilterDefinition => ({
    id,
    label,
    icon,
    type: "multiple",
    options: group.map((scope) => ({ value: scope.key, label: scope.name })),
    value: group.map((scope) => scope.key).filter((key) => selectedScopeKeys.includes(key)),
    onChange: (keys) => {
      // A newly picked form starts on confirmed participants.
      for (const key of keys) {
        if (id === "applications" && !selectedScopeKeys.includes(key)) {
          onParticipantStatusesChange(key, ["confirmed"]);
        }
      }
      const inGroup = new Set(group.map((scope) => scope.key));
      onScopeChange([...selectedScopeKeys.filter((key) => !inGroup.has(key)), ...keys]);
    },
  });

  // H27: each form keeps its own participant status; none picked means everyone.
  const statusFilters = selected.map(
    (scope): FilterDefinition => ({
      id: `status:${scope.key}`,
      label:
        selected.length > 1
          ? `${t("statisticsParticipants")}: ${scope.name}`
          : t("statisticsParticipants"),
      icon: CheckCircleIcon,
      type: "multiple",
      options: STATISTICS_PARTICIPANT_STATUSES.map((status) => ({
        value: status,
        label: t(STATUS_LABELS[status]),
      })),
      value: participantStatusesByApplication[scope.key] ?? ["confirmed"],
      onChange: (statuses) =>
        onParticipantStatusesChange(
          scope.key,
          STATISTICS_PARTICIPANT_STATUSES.filter((status) => statuses.includes(status)),
        ),
    }),
  );

  return (
    <FilterMenu
      filters={[
        ...(applications.length
          ? [scopeFilter("applications", t("applications"), TicketIcon, applications)]
          : []),
        ...(roles.length ? [scopeFilter("roles", t("rolesTitle"), UsersIcon, roles)] : []),
        ...statusFilters,
      ]}
    />
  );
}
