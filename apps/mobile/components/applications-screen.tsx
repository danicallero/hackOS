import {
  type ApplicationWorkspace,
  statusesForWorkspace,
  visibleApplicationWorkspaces,
} from "@hackos/shared/application-workflow";
import { SSE_TOPICS } from "@hackos/shared/events";
import { useState } from "react";
import { ApplicationList, type ApplicationSort } from "@/components/application-list";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import { TitledPage } from "@/components/titled-page";
import { ViewTabs } from "@/components/view-tabs";
import { apiFetch } from "@/lib/api";
import type { ApplicationFormSummary } from "@/lib/applications";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { canDecideApplications, canReviewApplications, canSeeApplications } from "@/lib/tabs";
import { useFocusedRead } from "@/lib/use-focused-read";
import { useStreamRefresh } from "@/lib/use-stream-refresh";

const WORKSPACE_LABEL: Record<ApplicationWorkspace, MessageKey> = {
  review: "dataStatusReview",
  waitlist: "waitlist",
  outbox: "workspaceOutbox",
  sent: "workspaceSentDecisions",
};

type CountedForm = ApplicationFormSummary & { statuses: Record<string, number> };

async function readForms(): Promise<CountedForm[]> {
  const { applications } = await apiFetch<{ applications: ApplicationFormSummary[] }>(
    "/api/applications",
  );
  return Promise.all(
    applications.map(async ({ id, name }) => {
      const { statuses } = await apiFetch<{ statuses: Record<string, number> }>(
        `/api/applications/${id}/responses/counts`,
      );
      return { id, name, statuses };
    }),
  );
}

const countIn = (form: CountedForm, workspace: ApplicationWorkspace) =>
  statusesForWorkspace(workspace).reduce((sum, status) => sum + (form.statuses[status] ?? 0), 0);

/** H13, H14, H57: the applications of a form, by what is left to do with them. */
export default function ApplicationsScreen() {
  const { me } = useMeContext();
  const { t } = useLocale();
  const capabilities = me?.capabilities ?? [];
  if (canSeeApplications(capabilities)) {
    return (
      <ApplicationViews
        canReview={canReviewApplications(capabilities)}
        workspaces={visibleApplicationWorkspaces({
          review: canReviewApplications(capabilities),
          decide: canDecideApplications(capabilities),
        })}
      />
    );
  }
  return (
    <TitledPage title={t("applications")} back="/(tabs)/others/account">
      <ScreenState icon="lock.fill" art="locked" title={t("noAccessTitle")} />
    </TitledPage>
  );
}

function ApplicationViews({
  canReview,
  workspaces,
}: {
  canReview: boolean;
  workspaces: ApplicationWorkspace[];
}) {
  const { t } = useLocale();
  const { data: forms, error, load } = useFocusedRead(readForms);
  useStreamRefresh(() => void load(), { domains: [SSE_TOPICS.APPLICATIONS] });
  const [formId, setFormId] = useState<number | null>(null);
  const [workspace, setWorkspace] = useState(workspaces[0]);
  const [sort, setSort] = useState<ApplicationSort>("submitted_at");
  const [unscored, setUnscored] = useState(false);
  const [query, setQuery] = useState("");
  const form =
    forms?.find(({ id }) => id === formId) ??
    forms?.find((candidate) => countIn(candidate, workspaces[0]) > 0) ??
    forms?.[0];

  if (!forms || !form) {
    return (
      <TitledPage title={t("applications")} back="/(tabs)/others/account" onRefresh={load}>
        {forms ? (
          <EmptyState icon="doc.text" art="inbox" title={t("noApplicationsYet")} />
        ) : (
          <RequestFeedback loading={!error} error={error} onRetry={() => void load()} />
        )}
      </TitledPage>
    );
  }

  return (
    <ApplicationList
      // Another form or view is another list: it starts at the top.
      key={`${form.id}-${workspace}`}
      formId={form.id}
      workspace={workspace}
      sort={sort}
      unscored={unscored}
      query={query}
      onQuery={setQuery}
      onRefresh={load}
      onClearFilters={() => setUnscored(false)}
      actions={[
        forms.length > 1 && {
          icon: "doc.text",
          label: t("applicationsForm"),
          menu: forms.map(({ id, name }) => ({
            id: String(id),
            title: name,
            icon: id === form.id ? ("checkmark" as const) : undefined,
            onPress: () => setFormId(id),
          })),
        },
        {
          filter: {
            accessibilityLabel: t("scheduleFilter"),
            active: unscored,
            items: [
              {
                id: "submitted_at",
                label: t("applicationsSortArrival"),
                section: t("helpSort"),
                choice: true,
                selected: sort === "submitted_at",
              },
              {
                id: "avg_score",
                label: t("applicationsSortScore"),
                section: t("helpSort"),
                choice: true,
                selected: sort === "avg_score",
              },
              ...(canReview
                ? [{ id: "unscored", label: t("applicationsUnscored"), selected: unscored }]
                : []),
            ],
            onSelect: (id) =>
              id === "unscored" ? setUnscored(!unscored) : setSort(id as ApplicationSort),
          },
        },
      ]}
      header={
        <ViewTabs
          views={workspaces.map((id) => ({
            id,
            label: t(WORKSPACE_LABEL[id]),
            count: countIn(form, id),
          }))}
          selected={workspace}
          onSelect={setWorkspace}
        />
      }
      title={forms.length > 1 ? form.name : t("applications")}
    />
  );
}
