import { applicationStatusLabelKey } from "@hackos/shared/application-workflow";
import { useRouter } from "expo-router";
import { ApplicationStatus } from "@/components/application-status";
import { Section, Separator } from "@/components/native-ui";
import { PageRow, PageSection } from "@/components/page-section";
import { RequestFeedback } from "@/components/RequestFeedback";
import { applicationDate, type PersonApplication, useApplicationsRead } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { canSeeApplications } from "@/lib/tabs";

/** H13, H57: a person's applications on their page, for who can read them. */
export function PersonApplications(props: { userId: number; card?: boolean }) {
  const { me } = useMeContext();
  return canSeeApplications(me?.capabilities ?? []) ? <ApplicationsOfPerson {...props} /> : null;
}

function ApplicationsOfPerson({ userId, card = false }: { userId: number; card?: boolean }) {
  const { t, language } = useLocale();
  const router = useRouter();
  const { data, error, load } = useApplicationsRead<{ responses: PersonApplication[] }>(
    `/api/users/${userId}/applications`,
  );
  if (error && !data) {
    return (
      <RequestFeedback
        error={error}
        message={t("applicationsPersonError")}
        onRetry={() => void load()}
      />
    );
  }
  if (!data?.responses.length) return null;
  const rows = data.responses.map((application) => (
    <PageRow
      key={application.id}
      inset={card}
      title={application.application_name}
      subtitle={
        application.submitted_at &&
        t("submittedOnPrefix", { date: applicationDate(application.submitted_at, language) })
      }
      trailing={<ApplicationStatus status={application.status} viewer="staff" />}
      trailingLabel={t(applicationStatusLabelKey(application.status))}
      onPress={() =>
        router.push({
          pathname: "/others/applications/[id]",
          params: { id: String(application.id) },
        })
      }
    />
  ));
  if (!card) return <PageSection title={t("applications")}>{rows}</PageSection>;
  return (
    <Section title={t("applications")}>
      {rows.flatMap((row, index) =>
        index > 0 ? [<Separator key={`line-${row.key}`} />, row] : [row],
      )}
    </Section>
  );
}
