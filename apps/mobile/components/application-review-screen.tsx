import { logisticsPreviewFields, withLogisticsSection } from "@hackos/shared/application-form";
import { applicationDecisions } from "@hackos/shared/application-workflow";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { SSE_TOPICS } from "@hackos/shared/events";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Stack } from "expo-router/stack";
import { Fragment, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { usePullRefresh } from "@/components/app-refresh-control";
import { ApplicationScore } from "@/components/application-score";
import { ApplicationStatus } from "@/components/application-status";
import { ApplicationUnread } from "@/components/application-unread";
import { DynamicForm } from "@/components/dynamic-form";
import { HeaderActions } from "@/components/header-actions";
import { ActionButton, InfoRow, Section, SectionFooter, Separator } from "@/components/native-ui";
import { transparentDetailHeaderOptions } from "@/components/navigation";
import { PersonHeroPage } from "@/components/person-hero-page";
import { PERSON_TEXT_INSET, ProfileRow } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScoreMark } from "@/components/score-mark";
import { SkeletonGroup, SkeletonSection } from "@/components/skeleton";
import { alert } from "@/lib/alert";
import { apiErrorText } from "@/lib/api-error-reason";
import { applicationNeighbours } from "@/lib/application-queue";
import {
  type ApplicationReview,
  applicationAnswers,
  applicationDate,
  applicationFiles,
  decideApplication,
  isPhoneDecision,
  type PhoneDecision,
  useApplicationsRead,
} from "@/lib/applications";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { showFailure } from "@/lib/show-failure";
import { canDecideApplications, has } from "@/lib/tabs";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { space } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { rowShare } from "@/theme/row-share";

const LABEL: Record<PhoneDecision, MessageKey> = {
  accept: "accept",
  reject: "reject",
  rejectResubmit: "rejectAllowResubmit",
  waitlist: "moveToWaitlist",
  send: "sendDecision",
  review: "backToReview",
  resend: "resendDecision",
  reaccept: "reaccept",
  confirmOverride: "confirmOverride",
  revoke: "revokeSpot",
  declineOverride: "declineOverride",
};

/** What reaches the applicant or cannot be taken back is asked first. */
const WARNING: Partial<Record<PhoneDecision, MessageKey>> = {
  send: "applicationsSendWarning",
  resend: "applicationsSendWarning",
  reaccept: "reacceptWarning",
  confirmOverride: "applicationsConfirmWarning",
  revoke: "revokeSpotWarning",
  declineOverride: "declineOverrideWarning",
};

const ON_PAGE: PhoneDecision[] = ["send", "accept", "reject"];

/** H13, H14, H15, H57. */
export default function ApplicationReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const capabilities = me?.capabilities ?? [];
  const canDecide = canDecideApplications(capabilities);
  const override = has(capabilities, CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE);
  const [busy, setBusy] = useState<PhoneDecision | null>(null);
  const [everything, setEverything] = useState(false);
  const { data, error, load } = useApplicationsRead<ApplicationReview>(`/api/responses/${id}`);
  const refreshControl = usePullRefresh(load);
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { intolerances } = useFoodIntolerances(data?.application.ask_food_intolerances ?? false);
  useStreamRefresh(() => void load(), { domains: [SSE_TOPICS.APPLICATIONS] });

  async function run(decision: PhoneDecision) {
    if (!data || busy) return;
    setBusy(decision);
    try {
      await decideApplication(data.response.id, decision);
      void haptic("success");
    } catch (cause) {
      void haptic("error");
      showFailure(cause, apiErrorText(cause, t, t("actionFailed")), () => void run(decision));
    } finally {
      await load();
      setBusy(null);
    }
  }

  function choose(decision: PhoneDecision) {
    const warning = WARNING[decision];
    if (!warning) return void run(decision);
    alert(t(LABEL[decision]), t(warning), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t(LABEL[decision]),
        style: decision === "revoke" || decision === "declineOverride" ? "destructive" : "default",
        onPress: () => void run(decision),
      },
    ]);
  }

  if (!data) {
    return error ? (
      <ApplicationUnread
        title={t("applications")}
        back="/others/applications"
        error={error}
        load={load}
      />
    ) : (
      <>
        <Stack.Screen options={transparentDetailHeaderOptions} />
        <PersonHeroPage userId={0} identity={null}>
          <SkeletonGroup>
            <SkeletonSection rows={2} />
            <SkeletonSection rows={4} title />
          </SkeletonGroup>
        </PersonHeroPage>
      </>
    );
  }

  const { response, user, application } = data;
  const decisions = applicationDecisions(response.status, { override })
    .filter(isPhoneDecision)
    .filter(
      (decision) => canDecide || decision === "confirmOverride" || decision === "declineOverride",
    );
  const onPage = ON_PAGE.filter((decision) =>
    decisions.includes("send") ? decision === "send" : decisions.includes(decision),
  );
  const inMenu = decisions.filter((decision) => !onPage.includes(decision));

  const answers = applicationAnswers(response.responses, user);
  const fields = [
    ...application.template,
    ...logisticsPreviewFields(
      application.ask_shirt_size,
      application.ask_food_intolerances,
      intolerances,
      [],
    ),
  ];
  const hidden = new Set(everything ? [] : application.review_hidden_fields);
  const shown = fields.filter((field) => !hidden.has(field.key));
  const mine = data.reviews.find((review) => review.author_id === me?.id);
  const around = applicationNeighbours(response.id);
  const step = (
    to: number | null | undefined,
    icon: "chevron.up" | "chevron.down",
    label: string,
  ) =>
    around && {
      icon,
      label,
      disabled: !to,
      onPress: () => to && router.setParams({ id: String(to) }),
    };
  const others = data.reviews.filter((review) => review !== mine);

  return (
    <>
      <Stack.Screen options={transparentDetailHeaderOptions} />
      <HeaderActions
        right={[
          step(around?.previous, "chevron.up", t("applicationsPrevious")),
          step(around?.next, "chevron.down", t("applicationsNext")),
          "gap",
          {
            icon: "ellipsis",
            label: t("applicationsMore"),
            disabled: busy !== null,
            menu: [
              {
                id: "profile",
                title: t("applicationsOpenPerson"),
                icon: "person.crop.circle",
                onPress: () =>
                  router.push({
                    pathname: "/others/person/[id]",
                    params: { id: String(response.user_id) },
                  }),
              },
              ...inMenu.map((decision) => ({
                id: decision,
                title: t(LABEL[decision]),
                onPress: () => choose(decision),
              })),
            ],
          },
        ]}
      />
      <PersonHeroPage
        key={response.id}
        userId={response.user_id}
        identity={{
          name: user.name ?? user.email,
          email: user.name ? user.email : null,
          role: application.name,
          photoUrl: user.photo_url,
        }}
        wholeName
        refreshControl={refreshControl}
        notices={error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
        headerAccessory={
          <View style={{ alignItems: "center", gap: space.sm, paddingTop: space.sm }}>
            <ApplicationStatus
              status={response.status}
              viewer="staff"
              returnOnSend={response.return_on_send}
              centered
            />
          </View>
        }
        dock={
          onPage.length > 0 ? (
            <View style={{ flexDirection: accessibilityText ? "column" : "row", gap: space.md }}>
              {onPage.map((decision) => (
                <ActionButton
                  key={decision}
                  glass
                  variant={decision === "reject" ? "quiet" : "filled"}
                  destructive={decision === "reject"}
                  label={t(LABEL[decision])}
                  busy={busy === decision}
                  disabled={busy !== null}
                  onPress={() => choose(decision)}
                  style={rowShare(!accessibilityText)}
                />
              ))}
            </View>
          ) : undefined
        }
      >
        {response.rejection_reason ? (
          <Section>
            <InfoRow label={t("rejectionReason")} value={response.rejection_reason} />
          </Section>
        ) : null}
        {has(capabilities, CAPABILITIES.APPLICATIONS_REVIEW) ? (
          <ApplicationScore responseId={response.id} review={mine} onSaved={() => void load()} />
        ) : null}
        {others.length > 0 ? (
          <Section title={t("applicationsTeamReviews")}>
            {others.map((review, index) => (
              <Fragment key={review.author_id}>
                {index > 0 ? <Separator inset={PERSON_TEXT_INSET} /> : null}
                <ProfileRow
                  inset
                  item={{
                    userId: review.author_id,
                    name: review.author_name,
                    uri: review.photo_url ?? null,
                    subtitle: review.notes,
                  }}
                  trailing={review.score === null ? undefined : <ScoreMark score={review.score} />}
                />
              </Fragment>
            ))}
          </Section>
        ) : null}
        <DynamicForm
          readOnly
          review
          template={shown}
          sections={withLogisticsSection(
            application.sections,
            application.ask_shirt_size || application.ask_food_intolerances,
          )}
          responses={answers}
          files={applicationFiles(shown, answers)}
        />
        {response.submitted_at ? (
          <SectionFooter>
            {t("submittedOnPrefix", { date: applicationDate(response.submitted_at, language) })}
          </SectionFooter>
        ) : null}
        {hidden.size > 0 ? (
          <ActionButton label={t("viewAllDetails")} onPress={() => setEverything(true)} />
        ) : null}
      </PersonHeroPage>
    </>
  );
}
