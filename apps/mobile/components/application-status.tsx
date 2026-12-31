import {
  type ApplicationTone,
  applicantStatusLabelKey,
  applicationStatusLabelKey,
  applicationStatusNeedsAction,
  applicationStatusTone,
} from "@hackos/shared/application-workflow";
import type { ComponentProps } from "react";
import { Text } from "react-native";
import { useInk } from "@/components/form-ink";
import { StatusPill } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { type } from "@/theme";

const PILL_TONE: Record<ApplicationTone, ComponentProps<typeof StatusPill>["tone"]> = {
  neutral: "neutral",
  info: "accent",
  warning: "warning",
  success: "success",
  danger: "destructive",
};

/** H12, H14: a pill only while the reader still has something to do about it. */
export function ApplicationStatus({
  status,
  viewer,
  returnOnSend,
  centered = false,
}: {
  status: string;
  viewer: "staff" | "applicant";
  returnOnSend?: boolean;
  centered?: boolean;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const label = t(
    viewer === "staff"
      ? applicationStatusLabelKey(status, returnOnSend)
      : applicantStatusLabelKey(status),
  );
  if (!applicationStatusNeedsAction(status, viewer)) {
    return <Text style={{ ...type.subhead, color: ink.secondaryLabel }}>{label}</Text>;
  }
  return (
    <StatusPill
      tone={PILL_TONE[applicationStatusTone(status)]}
      style={centered ? { alignSelf: "center" } : undefined}
    >
      {label}
    </StatusPill>
  );
}
