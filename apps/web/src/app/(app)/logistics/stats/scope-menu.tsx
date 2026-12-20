"use client";

import {
  STATISTICS_PARTICIPANT_STATUSES,
  type StatisticsParticipantStatus,
} from "@hackos/shared/statistics";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";
import type { DataPhase, StatisticsScope } from "./model";

const STATUS_LABELS = {
  confirmed: "statisticsParticipantConfirmed",
  accepted_internal: "statisticsAcceptedInternal",
  accepted: "statisticsAcceptedSent",
} as const;

const DEFAULT_STATUSES: StatisticsParticipantStatus[] = ["confirmed"];

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

/**
 * H27: which people the figures count, as one quiet control that reads the
 * scope in words. The default (the main form's confirmed participants) is not
 * an applied filter: no badge and no chips; the label only names what changed.
 */
export function StatisticsScopeMenu({
  activePhase,
  scopes,
  defaultScopeKeys,
  selectedScopeKeys,
  participantStatusesByApplication,
  onScopeChange,
  onParticipantStatusesChange,
  onReset,
}: {
  activePhase: DataPhase;
  scopes: StatisticsScope[];
  defaultScopeKeys: string[];
  selectedScopeKeys: string[];
  participantStatusesByApplication: Record<string, StatisticsParticipantStatus[]>;
  onScopeChange: (keys: string[]) => void;
  onParticipantStatusesChange: (scopeKey: string, statuses: StatisticsParticipantStatus[]) => void;
  onReset: () => void;
}) {
  const { t } = useLocale();
  // The live figures of "during" take no scope.
  if (activePhase === "during" || scopes.length === 0) return null;

  const applications = scopes.filter((scope) => scope.kind === "application");
  const roles = scopes.filter((scope) => scope.kind === "role");
  const selected = scopes.filter((scope) => selectedScopeKeys.includes(scope.key));
  const statusesOf = (key: string) => participantStatusesByApplication[key] ?? DEFAULT_STATUSES;
  const changedStatuses = selected.filter(
    (scope) => scope.kind === "application" && !sameSet(statusesOf(scope.key), DEFAULT_STATUSES),
  );
  const isDefault = sameSet(selectedScopeKeys, defaultScopeKeys) && changedStatuses.length === 0;
  const defaultIsForm = defaultScopeKeys.every((key) =>
    applications.some((scope) => scope.key === key),
  );

  const statusWords = (key: string) => {
    const statuses = statusesOf(key);
    return statuses.length === 0 || statuses.length === STATISTICS_PARTICIPANT_STATUSES.length
      ? t("statsScopeAll")
      : statuses.map((status) => t(STATUS_LABELS[status]).toLowerCase()).join(", ");
  };
  const label = isDefault
    ? defaultIsForm
      ? t("statsScopeConfirmedParticipants")
      : selected.map((scope) => scope.name).join(", ")
    : selected.length === 1 && changedStatuses.length === 1
      ? `${t("statisticsParticipants")}: ${statusWords(selected[0].key)}`
      : selected.map((scope) => scope.name).join(", ") || t("statsScopeAll");

  const toggleScope = (scope: StatisticsScope) => {
    const on = selectedScopeKeys.includes(scope.key);
    // A newly picked form starts on confirmed participants.
    if (!on && scope.kind === "application") onParticipantStatusesChange(scope.key, ["confirmed"]);
    onScopeChange(
      on ? selectedScopeKeys.filter((key) => key !== scope.key) : [...selectedScopeKeys, scope.key],
    );
  };
  const toggleStatus = (scopeKey: string, status: StatisticsParticipantStatus) => {
    const current = statusesOf(scopeKey);
    const next = current.includes(status)
      ? current.filter((value) => value !== status)
      : [...current, status];
    // H27: each form keeps its own participant status; none picked means everyone.
    onParticipantStatusesChange(
      scopeKey,
      STATISTICS_PARTICIPANT_STATUSES.filter((value) => next.includes(value)),
    );
  };
  const keepOpen = (event: Event) => event.preventDefault();
  const selectedForms = selected.filter((scope) => scope.kind === "application");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="max-w-80 px-3">
          <span className="truncate">
            <span className="sr-only">{t("statsScopeLabel")}: </span>
            {label}
          </span>
          <CaretDownIcon aria-hidden="true" className="size-3.5 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {applications.length > 0 && (
          <>
            <DropdownMenuLabel>{t("applications")}</DropdownMenuLabel>
            {applications.map((scope) => (
              <DropdownMenuCheckboxItem
                key={scope.key}
                checked={selectedScopeKeys.includes(scope.key)}
                onSelect={keepOpen}
                onCheckedChange={() => toggleScope(scope)}
              >
                {scope.name}
              </DropdownMenuCheckboxItem>
            ))}
          </>
        )}
        {selectedForms.map((scope) => (
          <div key={`status-${scope.key}`}>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>
              {selectedForms.length > 1
                ? `${t("statisticsParticipants")}: ${scope.name}`
                : t("statisticsParticipants")}
            </DropdownMenuLabel>
            {STATISTICS_PARTICIPANT_STATUSES.map((status) => (
              <DropdownMenuCheckboxItem
                key={status}
                checked={statusesOf(scope.key).includes(status)}
                onSelect={keepOpen}
                onCheckedChange={() => toggleStatus(scope.key, status)}
              >
                {t(STATUS_LABELS[status])}
              </DropdownMenuCheckboxItem>
            ))}
          </div>
        ))}
        {roles.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("rolesTitle")}</DropdownMenuLabel>
            {roles.map((scope) => (
              <DropdownMenuCheckboxItem
                key={scope.key}
                checked={selectedScopeKeys.includes(scope.key)}
                onSelect={keepOpen}
                onCheckedChange={() => toggleScope(scope)}
              >
                {scope.name}
              </DropdownMenuCheckboxItem>
            ))}
          </>
        )}
        {!isDefault && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onReset}>{t("resetScope")}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
