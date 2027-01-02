"use client";

// H10-H15, H57: without applications:decide, Outbox and Sent are read-only; each
// send/resend/revoke is gated in ResponsesTab and ReviewModal. i18n labels carry
// {en,es,gl} (docs/product/rules.md §2).

import { visibleApplicationWorkspaces } from "@hackos/shared/application-workflow";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useParams, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AuditHistory } from "@/components/audit/audit-history";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { FormRowsVariant } from "@/components/common/form-rows";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { SettingsNav } from "@/components/common/settings-layout";
import { SkeletonKpiStrip, SkeletonRecord, SkeletonRegion } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { QuestionsCard } from "@/components/forms/questions-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLiveQuery } from "@/hooks/use-live-query";
import {
  confirmDiscardUnsavedChanges,
  useLeaveDeleted,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { type ApplicationForm, type ApplicationStats, windowState } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";
import { applicationFunnel } from "../../logistics/stats/funnel";
import { FunnelFigures } from "../../logistics/stats/funnel-summary";
import { DeleteApplicationModal } from "./delete-application-modal";
import { DuplicatesTab } from "./duplicates-tab";
import { LateGrantsTab } from "./late-grants-tab";
import { ApplicationDangerZone, MetadataCard } from "./metadata-card";
import { useSharedResponseFilters } from "./response-filters";
import { ResponsesTab } from "./responses-tab";
import { SendDecisionsModal } from "./send-decisions-modal";

const VIEW_LABELS = {
  review: "review",
  waitlist: "waitlist",
  outbox: "workspaceOutbox",
  sent: "workspaceSentDecisions",
  duplicates: "duplicatesTab",
  questions: "questions",
  settings: "formSettingsView",
} as const;

export default function ApplicationDetailPage() {
  const { t } = useLocale();
  const params = useParams<{ id: string }>();
  const leaveDeleted = useLeaveDeleted();
  const id = Number(params.id);

  const canManage = useCan(CAPABILITIES.APPLICATIONS_MANAGE);
  const canReview = useCan(CAPABILITIES.APPLICATIONS_REVIEW);
  const canDecide = useCan(CAPABILITIES.APPLICATIONS_DECIDE);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  // H57
  const canSeeDecisions = canReview || canDecide;
  const applicationTabs = [
    ...visibleApplicationWorkspaces({ review: canReview, decide: canDecide }),
    canReview ? "duplicates" : null,
    canManage ? "questions" : null,
    canManage || canDecide ? "settings" : null,
  ].filter(
    (
      value,
    ): value is
      | "review"
      | "waitlist"
      | "outbox"
      | "sent"
      | "duplicates"
      | "questions"
      | "settings" => value !== null,
  );
  // nav.ts requires manage, review or decide, so applicationTabs is never empty.
  const searchParams = useSearchParams();
  const responseRequested = searchParams.has("response");
  const settingsSections = [
    ...(canManage ? [{ id: "basics", label: t("builderBasics") }] : []),
    ...(canDecide ? [{ id: "late", label: t("lateGrantsTab") }] : []),
    ...(canManage ? [{ id: "danger", label: t("dangerZone") }] : []),
  ];
  const requestedSettings =
    searchParams.get("section") ?? (searchParams.get("tab") === "late" ? "late" : null);
  const selectedSettings =
    settingsSections.find(
      (section) => section.id === (requestedSettings === "form" ? "basics" : requestedSettings),
    )?.id ?? settingsSections[0]?.id;

  const defaultTab =
    responseRequested && canReview
      ? "review"
      : (applicationTabs[0] as (typeof applicationTabs)[number]);
  const sharedFilters = useSharedResponseFilters();
  const { tab, setTab } = useUrlTab({
    values: applicationTabs,
    defaultValue: defaultTab,
    aliases: { builder: "questions", late: "settings" },
  });

  // H11-H14: the protected metadata endpoint lets decision-only staff open a closed form.
  const {
    data: form,
    error: formError,
    loading: formLoading,
    refetch: refetchForm,
  } = useLiveQuery(
    () => api.get<ApplicationForm>(`/api/applications/${id}`),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: Number.isFinite(id), resourceKey: ["application", id, "form"] },
  );
  const loadForm = async () => refetchForm();
  const {
    data: stats,
    error: statsError,
    refetch: refetchStats,
  } = useLiveQuery(
    (signal) =>
      api.post<ApplicationStats>(
        "/api/statistics/query",
        { scopes: [`application:${id}`], panel_keys: ["overview"] },
        { signal },
      ),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: canStats && Number.isFinite(id), resourceKey: ["application", id, "overview"] },
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [responsesReload, setResponsesReload] = useState(0);
  const [sendTarget, setSendTarget] = useState<{
    wave: number;
    count: number;
    waves: number[];
    numbered: boolean;
  } | null>(null);

  const metadataDirtyRef = useRef(false);
  const questionsDirtyRef = useRef(false);
  const [builderDirty, setBuilderDirty] = useState(false);
  const recomputeBuilderDirty = useCallback(() => {
    setBuilderDirty(metadataDirtyRef.current || questionsDirtyRef.current);
  }, []);
  const setMetadataDirty = useCallback(
    (dirty: boolean) => {
      metadataDirtyRef.current = dirty;
      recomputeBuilderDirty();
    },
    [recomputeBuilderDirty],
  );
  const setQuestionsDirty = useCallback(
    (dirty: boolean) => {
      questionsDirtyRef.current = dirty;
      recomputeBuilderDirty();
    },
    [recomputeBuilderDirty],
  );
  useUnsavedChangesGuard(builderDirty);

  function isApplicationTab(value: string): value is (typeof applicationTabs)[number] {
    return (applicationTabs as readonly string[]).includes(value);
  }

  async function changeTab(next: string) {
    if (!isApplicationTab(next) || next === tab) return;
    if ((tab === "questions" || tab === "settings") && builderDirty) {
      if (!(await confirmDiscardUnsavedChanges(true))) return;
      metadataDirtyRef.current = false;
      questionsDirtyRef.current = false;
      flushSync(() => setBuilderDirty(false));
    }
    setTab(next);
  }

  async function newDecisionWave(activeWave: number) {
    try {
      await api.post(`/api/applications/${id}/decision-waves`, { active_wave: activeWave });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("decisionWaveCreateFailed")), t("newDecisionWave"));
    } finally {
      setResponsesReload((n) => n + 1);
    }
  }

  const sendLabel =
    sendTarget &&
    (sendTarget.numbered
      ? t("sendDecisionWaveCount", { wave: sendTarget.wave, total: sendTarget.count })
      : t("sendDecisionsCount", { total: sendTarget.count }));

  if (Number.isFinite(id) && formLoading && !form) {
    return <SkeletonRecord />;
  }

  if (!Number.isFinite(id) || (formError && !form)) {
    return (
      <PageState
        art={formError && canRetry(formError) ? "unplugged" : "lost"}
        title={t(formError && canRetry(formError) ? "couldNotLoadForm" : "formNotFound")}
        description={
          formError ? apiErrorText(formError, t, t("couldNotLoadForm")) : t("formCouldNotBeLoaded")
        }
        error={formError}
        onRetry={formError ? () => loadForm() : undefined}
      />
    );
  }

  const w = form ? windowState(form, t) : null;
  const responseView = tab !== "questions" && tab !== "settings";
  const views = (
    <UnderlineNav
      label={t("applicationWorkspaces")}
      value={tab}
      onValueChange={(value) => void changeTab(value)}
      items={applicationTabs.map((value) => ({
        value,
        label: t(VIEW_LABELS[value]),
        unsaved: (value === "questions" || value === "settings") && builderDirty && tab !== value,
      }))}
    />
  );
  async function deleteForm() {
    setDeleting(true);
    try {
      await api.delete(`/api/applications/${id}`);
      leaveDeleted("/applications");
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotDeleteApplication")), t("deleteApplication"));
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageLayout width="workspace">
      <Tabs
        value={tab}
        onValueChange={changeTab}
        className="block space-y-(--space-within-section)"
      >
        <PageHeader
          nav={views}
          context={<BackLink href="/applications" label={t("applications")} />}
          title={form ? form.name : t("applicationNumber", { id })}
          state={w?.exception ? <StatusBadge tone={w.tone}>{w.label}</StatusBadge> : undefined}
          secondaryActions={
            canDecide && tab === "outbox" && sendTarget && !sendTarget.numbered ? (
              <Button variant="outline" onClick={() => void newDecisionWave(sendTarget.wave)}>
                <PlusIcon aria-hidden="true" />
                {t("newDecisionWave")}
              </Button>
            ) : undefined
          }
          primaryAction={
            canDecide && tab === "outbox" && sendTarget && sendLabel ? (
              <Button disabled={sendTarget.count === 0} onClick={() => setSendOpen(true)}>
                <PaperPlaneTiltIcon aria-hidden="true" />
                {sendLabel}
              </Button>
            ) : undefined
          }
        />

        <DeleteApplicationModal
          name={form ? form.name : t("applicationNumber", { id })}
          rolesKept={form?.roles_kept_on_delete}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          pending={deleting}
          onConfirm={() => void deleteForm()}
        />

        {canDecide && sendTarget && (
          <SendDecisionsModal
            id={id}
            wave={sendTarget.wave}
            waves={sendTarget.waves}
            numbered={sendTarget.numbered}
            open={sendOpen}
            onOpenChange={setSendOpen}
            onSent={() => {
              setResponsesReload((n) => n + 1);
              void refetchStats();
            }}
          />
        )}

        {canStats && responseView && Boolean(statsError) && (
          <ContextualError
            message={apiErrorText(statsError, t, t("couldNotLoadStatistics"))}
            error={statsError}
            onRetry={() => refetchStats()}
          />
        )}
        {canStats && responseView && !stats?.counts_by_status && !statsError && (
          <SkeletonRegion>
            <SkeletonKpiStrip />
          </SkeletonRegion>
        )}
        {canStats && responseView && stats?.counts_by_status && (
          <FunnelFigures split funnel={applicationFunnel(stats)} />
        )}

        {applicationTabs.length > 0 && (
          <>
            {canManage && (
              <TabsContent value="questions">
                <div className="max-w-(--page-width-content)">
                  {form ? (
                    <QuestionsCard
                      form={form}
                      onSaved={loadForm}
                      onDirtyChange={setQuestionsDirty}
                    />
                  ) : (
                    <EmptyState
                      art="clock"
                      title={t("metadataUnavailable")}
                      description={t("metadataUnavailableDesc")}
                    />
                  )}
                </div>
              </TabsContent>
            )}
            {(canManage || canDecide) && (
              <TabsContent value="settings">
                <div className="grid min-w-0 gap-x-(--column-gap) gap-y-(--space-within-section) lg:grid-cols-[13.75rem_minmax(0,1fr)]">
                  <SettingsNav
                    label={t("formSettingsView")}
                    current={selectedSettings ?? null}
                    groups={[
                      {
                        id: "settings",
                        items: settingsSections.map((section) => ({
                          ...section,
                          href: `?tab=settings&section=${section.id}`,
                        })),
                      },
                    ]}
                  />
                  <div className="@container/settings min-w-0 max-w-200">
                    <FormRowsVariant value="settings">
                      {canManage && (
                        <div hidden={selectedSettings !== "basics"}>
                          {form ? (
                            <MetadataCard
                              form={form}
                              onSaved={loadForm}
                              onDirtyChange={setMetadataDirty}
                            />
                          ) : (
                            <EmptyState
                              art="clock"
                              title={t("metadataUnavailable")}
                              description={t("metadataUnavailableDesc")}
                            />
                          )}
                        </div>
                      )}
                      {canDecide && selectedSettings === "late" && <LateGrantsTab id={id} />}
                      {canManage && selectedSettings === "danger" && (
                        <ApplicationDangerZone
                          onDelete={() => {
                            // Handing out or removing a role does not refresh the form.
                            void loadForm();
                            setDeleteOpen(true);
                          }}
                        />
                      )}
                    </FormRowsVariant>
                    <AuditHistory
                      kind="application"
                      id={id}
                      className="pt-(--space-within-section)"
                    />
                  </div>
                </div>
              </TabsContent>
            )}

            {canReview && (
              <TabsContent value="review">
                <ResponsesTab
                  id={id}
                  template={form?.template ?? null}
                  sections={form?.sections ?? []}
                  askShirtSize={form?.ask_shirt_size ?? false}
                  askFoodIntolerances={form?.ask_food_intolerances ?? false}
                  reviewHiddenFields={form?.review_hidden_fields ?? []}
                  onStandardViewSaved={loadForm}
                  workspace="review"
                  shared={sharedFilters}
                />
              </TabsContent>
            )}
            {canReview && (
              <TabsContent value="waitlist">
                <ResponsesTab
                  id={id}
                  template={form?.template ?? null}
                  sections={form?.sections ?? []}
                  askShirtSize={form?.ask_shirt_size ?? false}
                  askFoodIntolerances={form?.ask_food_intolerances ?? false}
                  reviewHiddenFields={form?.review_hidden_fields ?? []}
                  onStandardViewSaved={loadForm}
                  workspace="waitlist"
                  shared={sharedFilters}
                />
              </TabsContent>
            )}
            {canSeeDecisions && (
              <TabsContent value="outbox">
                <ResponsesTab
                  id={id}
                  template={form?.template ?? null}
                  sections={form?.sections ?? []}
                  askShirtSize={form?.ask_shirt_size ?? false}
                  askFoodIntolerances={form?.ask_food_intolerances ?? false}
                  reviewHiddenFields={form?.review_hidden_fields ?? []}
                  onStandardViewSaved={loadForm}
                  workspace="outbox"
                  shared={sharedFilters}
                  onSendTarget={setSendTarget}
                  reloadToken={responsesReload}
                />
              </TabsContent>
            )}
            {canSeeDecisions && (
              <TabsContent value="sent">
                <ResponsesTab
                  id={id}
                  template={form?.template ?? null}
                  sections={form?.sections ?? []}
                  askShirtSize={form?.ask_shirt_size ?? false}
                  askFoodIntolerances={form?.ask_food_intolerances ?? false}
                  reviewHiddenFields={form?.review_hidden_fields ?? []}
                  onStandardViewSaved={loadForm}
                  workspace="sent"
                  shared={sharedFilters}
                />
              </TabsContent>
            )}
            {canReview && (
              <TabsContent value="duplicates" className="space-y-4">
                <DuplicatesTab
                  id={id}
                  template={form?.template ?? null}
                  sections={form?.sections ?? []}
                />
              </TabsContent>
            )}
          </>
        )}
      </Tabs>
    </PageLayout>
  );
}
