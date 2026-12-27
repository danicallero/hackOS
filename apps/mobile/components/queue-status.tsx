import { Text } from "react-native";
import { StatusPill } from "@/components/native-ui";
import type { useLocale } from "@/lib/i18n";
import { colors, type } from "@/theme";

export function queueStatusLabel(status: string, t: ReturnType<typeof useLocale>["t"]): string {
  switch (status) {
    case "called":
      return t("queueStatusCalled");
    case "in_room":
      return t("queueStatusInRoom");
    case "presenting":
      return t("queueStatusPresenting");
    case "completed":
      return t("queueStatusCompleted");
    case "disqualified":
      return t("queueStatusDisqualified");
    default:
      return t("queueStatusWaiting");
  }
}

/** H29: only a team that has to move or was thrown out stands apart. */
export function QueueStatus({
  status,
  t,
}: {
  status: string;
  t: ReturnType<typeof useLocale>["t"];
}) {
  const label = queueStatusLabel(status, t);
  if (status === "called") return <StatusPill tone="warning">{label}</StatusPill>;
  if (status === "disqualified") return <StatusPill tone="destructive">{label}</StatusPill>;
  return <Text style={{ ...type.subhead, color: colors.secondaryLabel }}>{label}</Text>;
}
