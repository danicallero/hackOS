import { Fragment } from "react";
import { type TextStyle, View } from "react-native";
import { AppText } from "@/components/app-text";
import { Section, Separator } from "@/components/native-ui";
import { ColumnChart, ShareBar } from "@/components/stat-charts";
import { TitleLine } from "@/components/title-line";
import {
  attendanceByRole,
  continuousHours,
  type EventStats,
  percent,
  topBy,
} from "@/lib/event-stats";
import { eventDayKey, formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { space } from "@/theme";

const TOP_ROWS = 5;
const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

/** H27: requires `logistics:stats`. */
export function EventStatistics({ stats }: { stats: EventStats }) {
  const { t, language } = useLocale();
  const roles = attendanceByRole(stats.attendanceByRole);
  const expected = roles.reduce((sum, row) => sum + row.eligible, 0);
  const inside = stats.currentlyPresent;
  const meals = topBy(stats.meals, (row) => row.distinctPeople, TOP_ROWS);
  const activities = topBy(stats.activities, (row) => row.attendees, TOP_ROWS);
  return (
    <>
      <Section title={t("eventStatsTitle")}>
        <View style={{ flexDirection: "row", paddingVertical: space.md }}>
          <Headline label={t("eventStatsInside")} value={inside} />
          <Headline
            label={t("eventStatsAccredited")}
            value={stats.accreditedCount}
            detail={
              expected > 0 ? t("eventStatsOfExpected", { expected: String(expected) }) : undefined
            }
          />
          <Headline label={t("eventStatsProjects")} value={stats.projects.total} />
        </View>
      </Section>

      <Arrivals buckets={stats.hourly.accreditations} />

      {roles.length > 0 ? (
        <Section title={t("eventStatsByRole")}>
          {roles.map((row, index) => (
            <Fragment key={row.role}>
              {index > 0 ? <Separator /> : null}
              <MetricRow
                label={row.role}
                detail={t("eventStatsRoleDetail", {
                  inside: String(row.inside),
                  accredited: String(row.accredited),
                  expected: String(row.eligible),
                })}
                accessibilityLabel={t("eventStatsRoleSummary", {
                  role: row.role,
                  inside: String(row.inside),
                  accredited: String(row.accredited),
                  expected: String(row.eligible),
                })}
                bar={{ whole: row.eligible, parts: [row.accredited, row.inside] }}
              />
            </Fragment>
          ))}
        </Section>
      ) : null}

      {stats.projects.total > 0 && stats.projects.challenges.length > 0 ? (
        <Section title={t("eventStatsChallenges")}>
          {stats.projects.challenges.map((row, index) => {
            const title = row.titleI18n?.[language] || row.title;
            return (
              <Fragment key={row.challengeId}>
                {index > 0 ? <Separator /> : null}
                <MetricRow
                  label={title}
                  value={row.projects}
                  accessibilityLabel={t("eventStatsChallengeSummary", {
                    challenge: title,
                    projects: String(row.projects),
                  })}
                  bar={{ whole: stats.projects.total, parts: [row.projects] }}
                />
              </Fragment>
            );
          })}
        </Section>
      ) : null}

      <Leaders
        title={t("eventStatsMeals")}
        rows={meals.map((row) => ({
          key: row.activityId,
          name: row.name,
          people: row.distinctPeople,
          presentAttendees: row.presentAttendees,
        }))}
        inside={inside}
      />
      <Leaders
        title={t("eventStatsActivities")}
        rows={activities.map((row) => ({
          key: row.activityId,
          name: row.name,
          people: row.attendees,
          presentAttendees: row.presentAttendees,
        }))}
        inside={inside}
      />
    </>
  );
}

function Headline({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <View
      accessible
      accessibilityLabel={[label, String(value), detail].filter(Boolean).join(", ")}
      style={{ alignItems: "center", flex: 1, gap: space.hair, paddingHorizontal: space.xs }}
    >
      <AppText variant="title2" style={tabular}>
        {value}
      </AppText>
      <AppText
        variant="footnote"
        tone="secondary"
        numberOfLines={2}
        style={{ textAlign: "center" }}
      >
        {label}
      </AppText>
      {detail ? (
        <AppText variant="caption" tone="secondary" style={tabular}>
          {detail}
        </AppText>
      ) : null}
    </View>
  );
}

function Arrivals({ buckets }: { buckets: EventStats["hourly"]["accreditations"] }) {
  const { language, t } = useLocale();
  const timeZone = useEventTimeZone();
  const hours = continuousHours(buckets);
  if (hours.length === 0) return null;
  const total = hours.reduce((sum, row) => sum + row.n, 0);
  const busiest = hours.reduce((top, row) => (row.n > top.n ? row : top), hours[0]);
  const first = hours[0].hour;
  const last = hours[hours.length - 1].hour;
  const severalDays = eventDayKey(first, timeZone) !== eventDayKey(last, timeZone);
  const hourLabel = (hour: number) =>
    formatEventTime(
      hour,
      language,
      severalDays
        ? { weekday: "short", hour: "numeric", minute: "2-digit" }
        : { hour: "numeric", minute: "2-digit" },
      timeZone,
    );
  const busiestLine = t("eventStatsBusiestHour", {
    hour: hourLabel(busiest.hour),
    count: String(busiest.n),
  });
  return (
    <Section title={t("eventStatsArrivals")}>
      <View style={{ gap: space.sm, padding: space.lg }}>
        <AppText variant="subhead" tone="secondary" style={tabular}>
          {busiestLine}
        </AppText>
        <ColumnChart
          values={hours.map((row) => row.n)}
          accessibilityLabel={`${t("eventStatsArrivalsSummary", {
            total: String(total),
            from: hourLabel(first),
            to: hourLabel(last),
          })} ${busiestLine}`}
        />
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            columnGap: space.sm,
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
          }}
        >
          <AppText variant="caption" tone="secondary">
            {hourLabel(first)}
          </AppText>
          {last !== first ? (
            <AppText variant="caption" tone="secondary">
              {hourLabel(last)}
            </AppText>
          ) : null}
        </View>
      </View>
    </Section>
  );
}

function Leaders({
  title,
  rows,
  inside,
}: {
  title: string;
  rows: Array<{ key: number; name: string; people: number; presentAttendees: number }>;
  inside: number;
}) {
  const { t } = useLocale();
  if (rows.length === 0) return null;
  return (
    <Section title={title}>
      {rows.map((row, index) => {
        const share = percent(row.presentAttendees, inside);
        const detail =
          share === null ? undefined : t("eventStatsShareOfInside", { share: String(share) });
        return (
          <Fragment key={row.key}>
            {index > 0 ? <Separator /> : null}
            <MetricRow
              label={row.name}
              value={row.people}
              detail={detail}
              accessibilityLabel={[
                row.name,
                t("eventStatsPeople", { count: String(row.people) }),
                detail,
              ]
                .filter(Boolean)
                .join(", ")}
              bar={share === null ? undefined : { whole: inside, parts: [row.presentAttendees] }}
            />
          </Fragment>
        );
      })}
    </Section>
  );
}

function MetricRow({
  label,
  value,
  detail,
  accessibilityLabel,
  bar,
}: {
  label: string;
  value?: number;
  detail?: string;
  accessibilityLabel: string;
  bar?: { whole: number; parts: number[] };
}) {
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      style={{ gap: space.hair, paddingHorizontal: space.lg, paddingVertical: space.row }}
    >
      <TitleLine
        align="baseline"
        gap={space.md}
        trailing={
          value === undefined ? null : (
            <AppText variant="headline" style={tabular}>
              {value}
            </AppText>
          )
        }
      >
        <AppText numberOfLines={2}>{label}</AppText>
      </TitleLine>
      {detail ? (
        <AppText variant="footnote" tone="secondary" style={tabular}>
          {detail}
        </AppText>
      ) : null}
      {bar ? <ShareBar whole={bar.whole} parts={bar.parts} /> : null}
    </View>
  );
}
