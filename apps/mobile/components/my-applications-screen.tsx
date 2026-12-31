import { useRouter } from "expo-router";
import { Linking } from "react-native";
import { ApplicationStatus } from "@/components/application-status";
import { EmptyState } from "@/components/native-ui";
import { PageRow, RowList } from "@/components/page-section";
import { RequestFeedback } from "@/components/RequestFeedback";
import { TitledPage } from "@/components/titled-page";
import {
  applicationDate,
  type MyApplicationSummary,
  useApplicationsRead,
} from "@/lib/applications";
import { EVENT_WEBSITE_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

/** H12: forms are filled in on the web; here each one is followed. */
export default function MyApplicationsScreen() {
  const { t, language } = useLocale();
  const router = useRouter();
  const { data, error, load } = useApplicationsRead<{ responses: MyApplicationSummary[] }>(
    "/api/me/applications",
  );
  const rows = data?.responses;
  return (
    <TitledPage title={t("myApplications")} back="/(tabs)/others/account" onRefresh={load}>
      {error ? (
        <RequestFeedback
          error={error}
          message={t("couldNotLoadYourApplications")}
          onRetry={() => void load()}
        />
      ) : null}
      {rows ? (
        rows.length > 0 ? (
          <RowList>
            {rows.map((row) => (
              <PageRow
                key={row.id}
                title={row.application_name}
                subtitle={
                  row.closed
                    ? t("applicationClosed")
                    : row.submitted_at &&
                      t("submittedOnPrefix", { date: applicationDate(row.submitted_at, language) })
                }
                trailing={
                  row.closed ? undefined : (
                    <ApplicationStatus status={row.status} viewer="applicant" />
                  )
                }
                onPress={() =>
                  router.push({
                    pathname: "/others/my-applications/[id]",
                    params: { id: String(row.application_id) },
                  })
                }
              />
            ))}
          </RowList>
        ) : (
          <EmptyState
            icon="doc.text"
            art="inbox"
            title={t("notAppliedYetTitle")}
            action={{
              label: t("applicationsSeeForms"),
              onPress: () => void Linking.openURL(`${EVENT_WEBSITE_URL}/my-applications`),
            }}
          />
        )
      ) : error ? null : (
        <RequestFeedback loading />
      )}
    </TitledPage>
  );
}
