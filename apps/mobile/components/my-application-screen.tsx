import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { ApplicationUnread } from "@/components/application-unread";
import { DynamicForm } from "@/components/dynamic-form";
import { ActionButton } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { TitledPage } from "@/components/titled-page";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import {
  applicationAnswers,
  applicationDate,
  applicationFiles,
  type MyApplication,
  useApplicationsRead,
} from "@/lib/applications";
import { EVENT_WEBSITE_URL } from "@/lib/env";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { subscribeToCategory } from "@/lib/notification-events";
import { showFailure } from "@/lib/show-failure";
import { colors, space, type } from "@/theme";

type Action = "confirm" | "decline" | "withdraw";

const OUTCOME: Record<string, { title: MessageKey; body?: MessageKey }> = {
  draft: { title: "notSubmittedYet" },
  review: { title: "dataStatusReview" },
  waitlist: { title: "onWaitlistTitle", body: "onWaitlistDesc" },
  accepted: { title: "youreInConfirmTitle", body: "youreInConfirmDesc" },
  confirmed: { title: "placeConfirmedSeeYou" },
  rejected: { title: "applicationRejectedTitle" },
  declined: { title: "declinedThisPlaceTitle", body: "declinedThisPlaceDesc" },
  expired: { title: "confirmationExpiredTitle", body: "confirmationExpiredDesc" },
};

const passed = (moment: string | null) => moment !== null && Date.parse(moment) <= Date.now();

/** H12, H15. */
export default function MyApplicationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLocale();
  const { refetch } = useMeContext();
  const [busy, setBusy] = useState<Action | null>(null);
  const { data, error, load } = useApplicationsRead<MyApplication>(
    `/api/applications/${id}/response`,
  );

  useEffect(() => subscribeToCategory("application", () => void load()), [load]);

  async function run(action: Action) {
    if (!data || busy) return;
    setBusy(action);
    try {
      await apiFetch(
        action === "withdraw"
          ? `/api/applications/${id}/response/withdraw`
          : `/api/me/responses/${data.id}/${action}`,
        { method: "POST" },
      );
      void haptic("success");
      // A confirmed place brings its role and its ticket.
      await refetch();
    } catch (cause) {
      void haptic("error");
      const fallback = t(
        action === "confirm"
          ? "couldNotConfirmPlace"
          : action === "decline"
            ? "couldNotReleasePlace"
            : "actionFailed",
      );
      showFailure(cause, apiErrorText(cause, t, fallback), () => void run(action));
    } finally {
      await load();
      setBusy(null);
    }
  }

  const ask = (
    action: Action,
    copy: { title: MessageKey; body: MessageKey; keep: MessageKey; confirm: MessageKey },
  ) =>
    alert(t(copy.title), t(copy.body), [
      { text: t(copy.keep), style: "cancel" },
      { text: t(copy.confirm), style: "destructive", onPress: () => void run(action) },
    ]);

  if (!data) {
    return (
      <ApplicationUnread
        title={t("myApplications")}
        back="/others/my-applications"
        error={error}
        load={load}
      />
    );
  }

  const status =
    data.status === "accepted" && passed(data.confirmation_expires_at) ? "expired" : data.status;
  const returned = status === "draft" && data.rejection_reason !== null;
  const closed = status === "draft" && !data.allow_resubmit_after_close && passed(data.close_at);
  const outcome: { title: MessageKey; body?: MessageKey } | undefined = closed
    ? { title: "applicationClosed" }
    : returned
      ? { title: "returnedForChanges" }
      : OUTCOME[status];
  const deadline =
    status === "accepted" && data.confirmation_expires_at
      ? t("deadlineLabel", { date: applicationDate(data.confirmation_expires_at, language) })
      : status === "draft" && !closed && data.close_at && !passed(data.close_at)
        ? t("applicationOpenUntil", { date: applicationDate(data.close_at, language) })
        : null;
  const lines = [data.rejection_reason, outcome?.body && t(outcome.body)].filter(Boolean);
  const answers = applicationAnswers(data.responses, data);

  return (
    <TitledPage
      title={data.application_name}
      back="/others/my-applications"
      onRefresh={load}
      gap={space.xxl}
    >
      {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
      <View style={{ gap: space.lg }}>
        <View style={{ gap: space.xs }}>
          <Text selectable dynamicTypeRamp="title2" style={{ ...type.title2, color: colors.label }}>
            {t(outcome?.title ?? "unknownStatus")}
          </Text>
          {lines.map((line) => (
            <Text key={line} selectable style={{ ...type.body, color: colors.secondaryLabel }}>
              {line}
            </Text>
          ))}
          {deadline ? (
            <Text selectable style={{ ...type.body, color: colors.label, fontWeight: "600" }}>
              {deadline}
            </Text>
          ) : null}
          {data.submitted_at && status !== "draft" ? (
            <Text selectable style={{ ...type.footnote, color: colors.secondaryLabel }}>
              {t("submittedOnPrefix", { date: applicationDate(data.submitted_at, language) })}
            </Text>
          ) : null}
        </View>
        {status === "draft" && !closed ? (
          <ActionButton
            variant="filled"
            label={t("applicationsContinueWeb")}
            onPress={() => void Linking.openURL(`${EVENT_WEBSITE_URL}/my-applications/${id}`)}
          />
        ) : null}
        {status === "accepted" ? (
          <View style={{ gap: space.sm }}>
            <ActionButton
              variant="filled"
              label={t("confirmPlace")}
              busy={busy === "confirm"}
              disabled={busy !== null}
              onPress={() => void run("confirm")}
            />
            <ActionButton
              variant="quiet"
              destructive
              label={t("declinePlace")}
              busy={busy === "decline"}
              disabled={busy !== null}
              onPress={() =>
                ask("decline", {
                  title: "declinePlaceQuestion",
                  body: "releaseEmailPlaceDesc",
                  keep: "keepMyPlace",
                  confirm: "declinePlace",
                })
              }
            />
          </View>
        ) : null}
        {status === "confirmed" ? (
          <ActionButton
            variant="quiet"
            destructive
            label={t("toastReleasePlace")}
            busy={busy === "decline"}
            onPress={() =>
              ask("decline", {
                title: "releaseYourPlace",
                body: "releaseYourPlaceDesc",
                keep: "keepMyPlace",
                confirm: "toastReleasePlace",
              })
            }
          />
        ) : null}
        {status === "waitlist" ? (
          <ActionButton
            variant="quiet"
            destructive
            label={t("withdrawFromWaitlist")}
            busy={busy === "withdraw"}
            onPress={() =>
              ask("withdraw", {
                title: "withdrawFromWaitlistQuestion",
                body: "withdrawFromWaitlistDesc",
                keep: "stayOnWaitlist",
                confirm: "leaveWaitlist",
              })
            }
          />
        ) : null}
      </View>
      <DynamicForm
        readOnly
        template={data.template}
        sections={data.sections}
        responses={answers}
        files={applicationFiles(data.template, answers)}
      />
    </TitledPage>
  );
}
