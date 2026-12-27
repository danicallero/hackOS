import { CAPABILITIES } from "@hackos/shared/capabilities";
import { Text, View } from "react-native";
import { EmptyState, InfoRow } from "@/components/native-ui";
import { SectionTitle } from "@/components/page-section";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView } from "@/components/symbol";
import { eventDayKey } from "@/lib/event-time";
import { type CoverageReport, clockRange, coverageDays, dayLabel } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { has } from "@/lib/tabs";
import { useHelpResource } from "@/lib/use-help-resource";
import { colors, space, type } from "@/theme";
import { CoverageDayStrip } from "./coverage-chart";
import { HelpPage } from "./primitives";
import { HelpGroup } from "./rows";

/** H67, H24. */
export function HelpCoverageScreen() {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const allowed = has(me?.capabilities ?? [], CAPABILITIES.HELPDESK_COVERAGE);
  const result = useHelpResource<CoverageReport>(
    allowed ? "/api/helpdesk/coverage?stepMinutes=60" : null,
  );
  const report = result.data;
  const peak = report ? Math.max(0, ...report.slots.map((slot) => slot.scheduled)) : 0;
  const days = report ? coverageDays(report.slots, (iso) => eventDayKey(iso)) : [];
  return (
    <HelpPage title={t("helpCoverage")} refresh={() => result.load()}>
      {allowed ? null : <EmptyState icon="lock.fill" art="locked" title={t("noAccessTitle")} />}
      <RequestFeedback
        loading={result.loading && !report}
        error={result.error}
        onRetry={() => void result.load()}
      />
      {report ? (
        <>
          <View style={{ gap: space.sm }}>
            <SectionTitle>{t("helpNow")}</SectionTitle>
            <View style={{ flexDirection: "row", gap: space.md }}>
              <CoverageStat
                icon="calendar"
                label={t("helpScheduledNowLabel")}
                value={report.now.scheduled}
              />
              <CoverageStat
                icon="person.crop.circle.badge.checkmark"
                label={t("insideVenue")}
                value={report.now.available}
              />
            </View>
          </View>
          {report.uncoveredTopics.length ? (
            <HelpGroup flush title={t("helpGaps")} count={report.uncoveredTopics.length}>
              {report.uncoveredTopics.map((topic) => (
                <InfoRow
                  key={topic.id}
                  icon="exclamationmark.triangle"
                  label={topic.name}
                  value={t("helpNobodyAvailable")}
                  valueStyle={{ color: colors.warningText }}
                />
              ))}
            </HelpGroup>
          ) : null}
          {report.now.topics.length ? (
            <HelpGroup flush title={t("helpCoverageCategories")} count={report.now.topics.length}>
              {report.now.topics.map((topic) => (
                <InfoRow
                  key={topic.id}
                  label={topic.name}
                  value={`${t("helpScheduledCount", { count: String(topic.scheduled) })}, ${t("helpInsideCount", { count: String(topic.available) })}`}
                />
              ))}
            </HelpGroup>
          ) : null}
          {days.length === 0 ? (
            <EmptyState
              icon="calendar.badge.clock"
              art="schedule"
              title={t("mobileStatesCoverageEmpty")}
            />
          ) : null}
          {days.map((day) => (
            <View key={day.key} style={{ gap: space.sm }}>
              <SectionTitle>{dayLabel(day.runs[0].startsAt, language)}</SectionTitle>
              <CoverageDayStrip slots={report.slots} dayKey={day.key} max={peak} />
              <HelpGroup flush>
                {day.runs.map((run) => (
                  <InfoRow
                    key={run.startsAt}
                    label={clockRange(run, language)}
                    value={
                      run.scheduled === 0
                        ? t("helpNobody")
                        : [
                            run.scheduled === 1
                              ? t("helpHelperCountOne")
                              : t("helpHelperCount", { count: String(run.scheduled) }),
                            ...run.topics.map((topic) => topic.name),
                          ].join(", ")
                    }
                    valueStyle={run.scheduled === 0 ? { color: colors.warningText } : undefined}
                  />
                ))}
              </HelpGroup>
            </View>
          ))}
        </>
      ) : null}
    </HelpPage>
  );
}

function CoverageStat({
  icon,
  label,
  value,
}: {
  icon: "calendar" | "person.crop.circle.badge.checkmark";
  label: string;
  value: number;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={{ flex: 1, gap: space.xxs, paddingVertical: space.xs }}
    >
      <SymbolView accessible={false} name={icon} size={18} tintColor={colors.accent} />
      <Text
        dynamicTypeRamp="title1"
        style={{
          ...type.title,
          color: colors.label,
          fontVariant: ["tabular-nums"],
          fontWeight: "700",
        }}
      >
        {value}
      </Text>
      <Text style={{ ...type.footnote, color: colors.secondaryLabel }}>{label}</Text>
    </View>
  );
}
