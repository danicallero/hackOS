import { AppText } from "@/components/app-text";
import { StatusPill } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { queueStatusName, queueStatusTone } from "@/lib/projects";

/** H29: only a team that has to move or was thrown out stands apart. */
export function QueueStatus({ status }: { status: string }) {
  const { t } = useLocale();
  const name = queueStatusName(status, t);
  if (status === "called" || status === "disqualified")
    return <StatusPill tone={queueStatusTone(status)}>{name}</StatusPill>;
  return (
    <AppText variant="subhead" tone="secondary">
      {name}
    </AppText>
  );
}
