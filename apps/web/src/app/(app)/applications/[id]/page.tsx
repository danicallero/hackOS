"use client";

// Application form record (H10–H15, H57), one view per job, each gated by
// capability: Review, Waitlist, Outbox and Sent are the responses; Duplicates
// (applications:review); Questions (applications:manage); Settings holds the
// form's settings (manage) and late submissions (applications:decide).
// A reviewer without applications:decide sees Outbox and Sent read-only:
// ResponsesTab and ReviewModal gate every send/resend/revoke on decide (H57).
//
// NOTE: the applications template uses templateFieldSchema (FIELD_KINDS), not
// the judging questionSchema. i18n labels carry {en,es,gl} (plan/07 §2).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { FormRowsVariant } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SaveStatus } from "@/components/common/save-status";
import { SettingsNav } from "@/components/common/settings-layout";
import { Spinner } from "@/components/common/spinner";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { QuestionsCard } from "@/components/forms/questions-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLiveQuery } from "@/hooks/use-live-query";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type ApplicationForm, type ApplicationStats, windowState } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";
import { applicationFunnel } from "../../logistics/stats/funnel";
import { FunnelSummary } from "../../logistics/stats/funnel-summary";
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
  const router = useRouter();
  const id = Number(params.id);

  const canManage = useCan(CAPABILITIES.APPLICATIONS_MANAGE);
  const canReview = useCan(CAPABILITIES.APPLICATIONS_REVIEW);
  const canDecide = useCan(CAPABILITIES.APPLICATIONS_DECIDE);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  // H57: a reviewer can see the outbox/sent rows read-only, not just deciders —
  // ResponsesTab/ReviewModal independently gate every actual action on canDecide.
  const canSeeDecisions = canReview || canDecide;
  // H57: the day-to-day lists come first, then the form's questions and settings.
  const applicationTabs = [
    canReview ? "review" : null,
    canReview ? "waitlist" : null,
    canSeeDecisions ? "outbox" : null,
    canSeeDecisions ? "sent" : null,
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
  // Access to this page already requires one of manage/review/decide (nav.ts),
  // so applicationTabs is never empty — the first gated tab is a safe default.
  const searchParams = useSearchParams();
  const responseRequested = searchParams.has("response");
  const settingsSections = [
    ...(canManage
      ? [
          { id: "basics", label: t("builderBasics") },
          { id: "dates", label: t("datesSettingsTitle") },
          { id: "admission", label: t("applicationAdmissionSettings") },
          { id: "logistics", label: t("builderLogistics") },
        ]
      : []),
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

  // H11-H14: every application workspace uses the protected metadata endpoint.
  // This lets decision-only staff open a closed form without granting the
  // builder's update controls. A failed live refresh keeps the last complete
  // shell, so stats, tabs and the active list survive a transient error.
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

  // The builder (Form settings + Questions) is the only tab with local
  // unsaved edits — track both cards' dirtiness so leaving the page (or
  // switching to another tab) while either is dirty asks for confirmation
  // instead of silently discarding the draft, matching the event-settings
  // builder's guard.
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
      await api.post(
        `/api/applications/${id}/decision-waves`,
        { active_wave: activeWave },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      );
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
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (!Number.isFinite(id) || (formError && !form)) {
    return (
      <div className="space-y-6">
        <EmptyState
          art="warning"
          title={t("formNotFound")}
          description={
            formError
              ? apiErrorText(formError, t, t("couldNotLoadForm"))
              : t("formCouldNotBeLoaded")
          }
        />
      </div>
    );
  }

  const w = form ? windowState(form, t) : null;
  // The funnel summarises responses, so the form's own views go without it.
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
      router.push("/applications");
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotDeleteApplication")), t("deleteApplication"));
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageLayout width="workspace">
      <Tabs value={tab} onValueChange={changeTab} className="block space-y-(--page-section-gap)">
        <PageHeader
          nav={views}
          context={<BackLink href="/applications" label={t("applications")} />}
          title={form ? form.name : t("applicationNumber", { id })}
          titleState={w && <StatusBadge tone={w.tone}>{w.label}</StatusBadge>}
          state={
            builderDirty && tab !== "questions" && tab !== "settings" ? (
              <SaveStatus state="unsaved" />
            ) : undefined
          }
          secondaryActions={
            canDecide && tab === "outbox" && sendTarget && !sendTarget.numbered ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton label={t("moreActions")} variant="outline">
                    <DotsThreeIcon aria-hidden="true" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => void newDecisionWave(sendTarget.wave)}>
                    <PlusIcon aria-hidden="true" />
                    {t("newDecisionWave")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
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

        <AlertModal
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t("deleteApplication")}
          description={t("deleteApplicationWarning")}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteAction")}
          destructive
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
            onRetry={() => refetchStats()}
          />
        )}
        {canStats && responseView && !stats?.counts_by_status && !statsError && (
          <StatsStripSkeleton />
        )}
        {canStats && responseView && stats?.counts_by_status && <StatsStrip stats={stats} />}

        {applicationTabs.length > 0 && (
          <>
            {canManage && (
              <TabsContent value="questions" className="pt-2">
                <div className="max-w-(--page-width-content)">
                  {form ? (
                    <QuestionsCard
                      form={form}
                      onSaved={loadForm}
                      onDirtyChange={setQuestionsDirty}
                    />
                  ) : (
                    <EmptyState
                      art="stop"
                      title={t("metadataUnavailable")}
                      description={t("metadataUnavailableDesc")}
                    />
                  )}
                </div>
              </TabsContent>
            )}
            {(canManage || canDecide) && (
              <TabsContent value="settings" className="pt-2">
                <div className="grid min-w-0 gap-8 lg:grid-cols-[13.75rem_minmax(0,1fr)]">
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
                        <div
                          hidden={
                            !["basics", "dates", "admission", "logistics"].includes(
                              selectedSettings ?? "",
                            )
                          }
                        >
                          {form ? (
                            <MetadataCard
                              key={selectedSettings}
                              form={form}
                              section={
                                selectedSettings === "dates" ||
                                selectedSettings === "admission" ||
                                selectedSettings === "logistics"
                                  ? selectedSettings
                                  : "basics"
                              }
                              onSaved={loadForm}
                              onDirtyChange={setMetadataDirty}
                            />
                          ) : (
                            <EmptyState
                              art="stop"
                              title={t("metadataUnavailable")}
                              description={t("metadataUnavailableDesc")}
                            />
                          )}
                        </div>
                      )}
                      {canDecide && selectedSettings === "late" && <LateGrantsTab id={id} />}
                      {canManage && selectedSettings === "danger" && (
                        <ApplicationDangerZone onDelete={() => setDeleteOpen(true)} />
                      )}
                    </FormRowsVariant>
                  </div>
                </div>
              </TabsContent>
            )}

            {canReview && (
              <TabsContent value="review" className="pt-2">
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
              <TabsContent value="waitlist" className="pt-2">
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
              <TabsContent value="outbox" className="pt-2">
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
              <TabsContent value="sent" className="pt-2">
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
              <TabsContent value="duplicates" className="space-y-4 pt-2">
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

function StatsStrip({ stats }: { stats: ApplicationStats }) {
  return <FunnelSummary funnel={applicationFunnel(stats)} className="rounded-surface border p-5" />;
}

// Same frame as the funnel summary so the tabs below do not move when statistics arrive (H72).
function StatsStripSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-5 rounded-surface border p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <Skeleton className="h-14 w-40" />
        <Skeleton className="h-14 w-32" />
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
        {["review", "waitlist", "accepted", "confirmed", "rejected", "dropped"].map((key) => (
          <Skeleton key={key} className="h-14" />
        ))}
      </div>
    </div>
  );
}
