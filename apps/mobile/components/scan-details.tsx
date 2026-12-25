import { Text, useWindowDimensions, View } from "react-native";
import { formatDeviceClock } from "@/lib/clock-options";
import { useLocale } from "@/lib/i18n";
import type { PendingScan, ScannerActivity, ScannerPerson } from "@/lib/scanner-types";
import { radius, type } from "@/theme";
import { colors } from "@/theme/colors";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { rowShare } from "@/theme/row-share";

/** Built once per roster snapshot so rows don't each rescan the roster. */
export interface PeopleLookup {
  byTicketToken(token: string): ScannerPerson | undefined;
  byUserId(userId: number): ScannerPerson | undefined;
  byBadgeId(badgeId: string): ScannerPerson | undefined;
}

function arrayPeopleLookup(people: ScannerPerson[]): PeopleLookup {
  return {
    byTicketToken: (token) => people.find((person) => person.ticketToken === token),
    byUserId: (userId) => people.find((person) => person.userId === userId),
    byBadgeId: (badgeId) =>
      people.find(
        (person) => person.badgeId === badgeId || person.revokedBadgeIds.includes(badgeId),
      ),
  };
}

export function buildPeopleIndex(people: ScannerPerson[]): PeopleLookup {
  const byTicketToken = new Map<string, ScannerPerson>();
  const byUserId = new Map<number, ScannerPerson>();
  const byBadgeId = new Map<string, ScannerPerson>();
  for (const person of people) {
    if (person.ticketToken && !byTicketToken.has(person.ticketToken)) {
      byTicketToken.set(person.ticketToken, person);
    }
    if (!byUserId.has(person.userId)) byUserId.set(person.userId, person);
    if (person.badgeId && !byBadgeId.has(person.badgeId)) byBadgeId.set(person.badgeId, person);
    for (const revoked of person.revokedBadgeIds) {
      if (!byBadgeId.has(revoked)) byBadgeId.set(revoked, person);
    }
  }
  return {
    byTicketToken: (token) => byTicketToken.get(token),
    byUserId: (userId) => byUserId.get(userId),
    byBadgeId: (badgeId) => byBadgeId.get(badgeId),
  };
}

export function findSubject(
  scan: PendingScan,
  people: ScannerPerson[] | PeopleLookup,
): ScannerPerson | undefined {
  const lookup = Array.isArray(people) ? arrayPeopleLookup(people) : people;
  const p = scan.payload;
  switch (p.kind) {
    case "accreditation":
      return lookup.byTicketToken(p.ticketToken);
    case "accreditation_user":
    case "badge_rotation":
    case "badge_removal":
      return lookup.byUserId(p.userId);
    case "presence":
      return lookup.byBadgeId(p.badgeId);
    case "activity":
      return p.ticketToken
        ? lookup.byTicketToken(p.ticketToken)
        : p.badgeId
          ? lookup.byBadgeId(p.badgeId)
          : undefined;
    case "presence_signal":
    case "presence_signal_activity":
      return lookup.byUserId(p.userId);
    case "presence_signal_edit_door":
    case "presence_signal_edit_activity":
      return undefined;
    case "presence_signal_delete": {
      const byUserId = p.userId === undefined ? undefined : lookup.byUserId(p.userId);
      if (byUserId) return byUserId;
      const badgeId = p.badgeId;
      if (!badgeId) return undefined;
      return lookup.byBadgeId(badgeId);
    }
  }
}

export function subjectLabel(
  scan: PendingScan,
  people: ScannerPerson[] | PeopleLookup,
): string | null {
  const person = findSubject(scan, people);
  if (!person) return null;
  return [person.name, person.surname].filter(Boolean).join(" ") || person.email;
}

function findActivityById(
  activities: ScannerActivity[] | Map<number, ScannerActivity>,
  id: number,
): ScannerActivity | undefined {
  return Array.isArray(activities) ? activities.find((a) => a.id === id) : activities.get(id);
}

export function detailLabel(
  scan: PendingScan,
  activities: ScannerActivity[] | Map<number, ScannerActivity>,
  t: ReturnType<typeof useLocale>["t"],
): string {
  const p = scan.payload;
  switch (p.kind) {
    case "accreditation":
    case "accreditation_user":
      return `${p.badgeId}, ${p.method}`;
    case "badge_rotation":
      return `${p.currentBadgeId} → ${p.newBadgeId}`;
    case "badge_removal":
      return p.reason;
    case "presence":
      return `${p.badgeId}, ${p.direction === "in" ? t("presenceSignalEntry") : t("presenceSignalExit")}`;
    case "activity": {
      const activity = findActivityById(activities, p.activityId);
      return `${p.badgeId}, ${activity?.name ?? `#${p.activityId}`}`;
    }
    case "presence_signal":
      return `#${p.userId}, ${p.direction === "in" ? t("presenceSignalEntry") : t("presenceSignalExit")}`;
    case "presence_signal_activity":
      return `#${p.userId}, ${findActivityById(activities, p.activityId)?.name ?? `#${p.activityId}`}`;
    case "presence_signal_edit_door":
      return `${t("edit")}, #${p.logId}`;
    case "presence_signal_edit_activity":
      return `${t("edit")}, #${p.logId}`;
    case "presence_signal_delete": {
      const context =
        p.source === "door"
          ? p.direction
            ? p.direction === "in"
              ? t("presenceSignalEntry")
              : t("presenceSignalExit")
            : null
          : p.activityId == null
            ? null
            : (findActivityById(activities, p.activityId)?.name ?? `#${p.activityId}`);
      return [
        t("delete"),
        p.source === "door" ? t("scannerPresence") : t("scannerActivity"),
        `#${p.logId}`,
        context,
        p.badgeId ? `${t("scannerFieldBadge")}: ${p.badgeId}` : null,
      ]
        .filter(Boolean)
        .join(", ");
    }
  }
}

export function scannerOperationLabel(
  scan: Pick<PendingScan, "kind">,
  t: ReturnType<typeof useLocale>["t"],
): string {
  switch (scan.kind) {
    case "activity":
      return t("scannerActivity");
    case "presence":
    case "presence_signal":
    case "presence_signal_activity":
      return t("scannerPresence");
    case "presence_signal_edit_door":
    case "presence_signal_edit_activity":
    case "presence_signal_delete":
      return t("scannerPresenceLog");
    case "accreditation":
    case "accreditation_user":
      return t("scannerAccreditation");
    case "badge_rotation":
    case "badge_removal":
      return t("scannerBadge");
  }
}

/**
 * What staff need to replicate a rejected scan by hand before discarding it; the local cache
 * resolves IDs the admin lookup can't.
 */
function manualLogDetails(
  scan: PendingScan,
  people: ScannerPerson[],
  activities: ScannerActivity[],
  { language, t }: Pick<ReturnType<typeof useLocale>, "language" | "t">,
): Array<{ label: string; value: string }> {
  const p = scan.payload;
  const subject = findSubject(scan, people);
  const details: Array<{ label: string; value: string }> = [];
  if (subject) {
    details.push({
      label: t("scannerFieldPerson"),
      value: `${[subject.name, subject.surname].filter(Boolean).join(" ") || subject.email} (${subject.email})`,
    });
    details.push({ label: t("scannerFieldUserId"), value: String(subject.userId) });
  } else if ("userId" in p && typeof p.userId === "number") {
    details.push({ label: t("scannerFieldUserId"), value: String(p.userId) });
  } else {
    details.push({ label: t("scannerFieldPerson"), value: t("scannerFieldUnknownPerson") });
  }
  switch (p.kind) {
    case "accreditation":
      details.push({ label: t("scannerFieldTicket"), value: p.ticketToken });
      details.push({ label: t("scannerFieldBadge"), value: p.badgeId });
      details.push({ label: t("scannerFieldMethod"), value: p.method });
      break;
    case "accreditation_user":
      details.push({ label: t("scannerFieldBadge"), value: p.badgeId });
      details.push({ label: t("scannerFieldMethod"), value: p.method });
      break;
    case "badge_rotation":
      details.push({ label: t("scannerFieldCurrentBadge"), value: p.currentBadgeId });
      details.push({ label: t("scannerFieldNewBadge"), value: p.newBadgeId });
      details.push({ label: t("scannerFieldReason"), value: p.reason });
      break;
    case "badge_removal":
      details.push({ label: t("scannerFieldCurrentBadge"), value: p.currentBadgeId });
      details.push({ label: t("scannerFieldReason"), value: p.reason });
      break;
    case "presence":
      details.push({ label: t("scannerFieldBadge"), value: p.badgeId });
      details.push({
        label: t("scannerFieldDirection"),
        value: p.direction === "in" ? t("presenceSignalEntry") : t("presenceSignalExit"),
      });
      details.push({
        label: t("scannerFieldTimestamp"),
        value: formatDeviceClock(p.scannedAt, language),
      });
      break;
    case "activity": {
      const activity = activities.find((a) => a.id === p.activityId);
      details.push({
        label: t(p.ticketToken ? "scannerFieldTicket" : "scannerFieldBadge"),
        value: p.ticketToken ?? p.badgeId ?? "",
      });
      details.push({
        label: t("scannerFieldActivity"),
        value: activity ? `${activity.name} (#${p.activityId})` : `#${p.activityId}`,
      });
      details.push({
        label: t("scannerFieldAllowRepeat"),
        value: p.allowRepeat ? t("scannerYes") : t("scannerNo"),
      });
      details.push({
        label: t("scannerFieldTimestamp"),
        value: formatDeviceClock(p.scannedAt, language),
      });
      break;
    }
    case "presence_signal":
      details.push({
        label: t("scannerFieldDirection"),
        value: p.direction === "in" ? t("presenceSignalEntry") : t("presenceSignalExit"),
      });
      details.push({
        label: t("scannerFieldTimestamp"),
        value: formatDeviceClock(p.occurredAt, language),
      });
      break;
    case "presence_signal_activity": {
      const activity = activities.find((a) => a.id === p.activityId);
      details.push({
        label: t("scannerFieldActivity"),
        value: activity ? `${activity.name} (#${p.activityId})` : `#${p.activityId}`,
      });
      details.push({
        label: t("scannerFieldTimestamp"),
        value: formatDeviceClock(p.occurredAt, language),
      });
      break;
    }
    case "presence_signal_edit_door":
      details.push({ label: t("scannerFieldLogId"), value: String(p.logId) });
      if (p.direction) {
        details.push({
          label: t("scannerFieldDirection"),
          value: p.direction === "in" ? t("presenceSignalEntry") : t("presenceSignalExit"),
        });
      }
      if (p.occurredAt) {
        details.push({
          label: t("scannerFieldTimestamp"),
          value: formatDeviceClock(p.occurredAt, language),
        });
      }
      break;
    case "presence_signal_edit_activity": {
      details.push({ label: t("scannerFieldLogId"), value: String(p.logId) });
      const activity = activities.find((a) => a.id === p.activityId);
      if (p.activityId != null) {
        details.push({
          label: t("scannerFieldActivity"),
          value: activity ? `${activity.name} (#${p.activityId})` : `#${p.activityId}`,
        });
      }
      if (p.occurredAt) {
        details.push({
          label: t("scannerFieldTimestamp"),
          value: formatDeviceClock(p.occurredAt, language),
        });
      }
      break;
    }
    case "presence_signal_delete":
      if (p.badgeId ?? subject?.badgeId) {
        details.push({
          label: t("scannerFieldBadge"),
          value: p.badgeId ?? subject?.badgeId ?? "",
        });
      }
      details.push({
        label: t("scannerFieldSource"),
        value: p.source === "door" ? t("scannerPresence") : t("scannerActivity"),
      });
      details.push({ label: t("scannerFieldLogId"), value: String(p.logId) });
      if (p.source === "door" && p.direction) {
        details.push({
          label: t("scannerFieldDirection"),
          value: p.direction === "in" ? t("presenceSignalEntry") : t("presenceSignalExit"),
        });
      }
      if (p.source === "activity" && p.activityId != null) {
        const activity = activities.find((item) => item.id === p.activityId);
        details.push({
          label: t("scannerFieldActivity"),
          value: activity ? `${activity.name} (#${p.activityId})` : `#${p.activityId}`,
        });
      }
      if (p.occurredAt) {
        details.push({
          label: t("scannerFieldTimestamp"),
          value: formatDeviceClock(p.occurredAt, language),
        });
      }
      if (p.notes) details.push({ label: t("scannerFieldNotes"), value: p.notes });
      break;
  }
  return details;
}

export function ManualLogDetails({
  scan,
  people,
  activities,
}: {
  scan: PendingScan;
  people: ScannerPerson[];
  activities: ScannerActivity[];
}) {
  const { language, t } = useLocale();
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const details = manualLogDetails(scan, people, activities, { language, t });
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ ...type.footnote, color: colors.secondaryLabel, lineHeight: 18 }}>
        {t("scannerManualLogHint")}
      </Text>
      <View
        style={{
          backgroundColor: colors.background,
          borderCurve: "continuous",
          borderRadius: radius.chip,
          overflow: "hidden",
        }}
      >
        {details.map((detail, index) => (
          <View
            key={detail.label}
            style={{
              borderTopColor: colors.separator,
              borderTopWidth: index === 0 ? 0 : 1,
              flexDirection: accessibilityText ? "column" : "row",
              gap: accessibilityText ? 2 : 8,
              paddingHorizontal: 10,
              paddingVertical: 8,
            }}
          >
            <Text
              style={{
                ...type.footnote,
                color: colors.secondaryLabel,
                width: accessibilityText ? undefined : 88,
              }}
            >
              {detail.label}
            </Text>
            <Text
              selectable
              style={{
                ...type.footnote,
                color: colors.label,
                ...rowShare(!accessibilityText),
                fontWeight: "600",
              }}
            >
              {detail.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
