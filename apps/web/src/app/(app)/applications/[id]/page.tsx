"use client";

// Application form detail (H11–H15, H57). Up to four tabs, gated per capability:
//   • Form (applications:manage) — edit metadata (window, quota, granted roles) and a
//     questions editor (add/remove/reorder template fields with i18n labels).
//     Persists via PATCH /api/applications/:id.
//   • Review (applications:review) — submitted responses: my-review score/
//     notes, shared staff-notes, and (for deciders) the accept/reject call.
//   • Outbox / Sent decisions (applications:review OR applications:decide) —
//     internal decisions not yet sent vs. every already-communicated final
//     status. A reviewer without applications:decide sees the same rows
//     read-only: ResponsesTab and ReviewModal both already gate every
//     send/resend/re-accept/revoke/confirm-override action strictly on
//     applications:decide, so widening tab *visibility* to reviewers doesn't
//     widen what they can do (H57). Optional stats strip needs logistics:stats.
//   • Late submissions (applications:decide) — permits for existing accounts to
//     submit outside the window (H10, H12).
//   • Duplicates (applications:review) — pairs that look like one person
//     applying twice; proposing a merge needs applications:edit-response.
//
// NOTE: the applications template uses templateFieldSchema (FIELD_KINDS), not
// the judging questionSchema. i18n labels carry {en,es,gl} (plan/07 §2).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ClockCountdownIcon } from "@phosphor-icons/react/dist/csr/ClockCountdown";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SaveStatus } from "@/components/common/save-status";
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
  // Day-to-day work first; form and duplicates are settings behind the gear.
  const applicationTabs = [
    canReview ? "review" : null,
    canReview ? "waitlist" : null,
    canSeeDecisions ? "outbox" : null,
    canSeeDecisions ? "sent" : null,
    canManage ? "builder" : null,
    canDecide ? "late" : null,
    canReview ? "duplicates" : null,
  ].filter(
    (
      value,
    ): value is "builder" | "review" | "waitlist" | "outbox" | "sent" | "late" | "duplicates" =>
      value !== null,
  );
  // Access to this page already requires one of manage/review/decide (nav.ts),
  // so applicationTabs is never empty — the first gated tab is a safe default.
  const responseRequested = useSearchParams().has("response");
  const defaultTab =
    responseRequested && canReview
      ? "review"
      : (applicationTabs[0] as (typeof applicationTabs)[number]);
  const sharedFilters = useSharedResponseFilters();
  const { tab, setTab } = useUrlTab({ values: applicationTabs, defaultValue: defaultTab });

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
    if (tab === "builder" && builderDirty) {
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
  // H57: the day-to-day lists are the page's views; form, late grants and duplicates sit behind the gear.
  const views = canSeeDecisions ? (
    <UnderlineNav
      label={t("applicationWorkspaces")}
      value={tab}
      onValueChange={(value) => void changeTab(value)}
      items={[
        ...(canReview
          ? [
              { value: "review" as const, label: t("review") },
              { value: "waitlist" as const, label: t("waitlist") },
            ]
          : []),
        { value: "outbox" as const, label: t("workspaceOutbox") },
        { value: "sent" as const, label: t("workspaceSentDecisions") },
      ]}
    />
  ) : undefined;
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
    <PageLayout>
      <Tabs value={tab} onValueChange={changeTab} className="block space-y-(--page-section-gap)">
        <PageHeader
          nav={views}
          context={<BackLink href="/applications" label={t("applications")} />}
          title={form ? form.name : t("applicationNumber", { id })}
          aside={
            form && w ? (
              <>
                <StatusBadge tone={w.tone}>{w.label}</StatusBadge>
                {/* Form settings and Questions save independently (two buttons,
                  two local statuses) — this aggregate keeps either one's
                  unsaved edit visible even while looking at the other card,
                  or after switching away to a different tab. */}
                {builderDirty && tab !== "builder" && <SaveStatus state="unsaved" />}
                {(canManage || canReview || canDecide) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton
                        label={t("applicationSettings")}
                        variant={
                          tab === "builder" || tab === "late" || tab === "duplicates"
                            ? "secondary"
                            : "outline"
                        }
                      >
                        <GearSixIcon aria-hidden="true" />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {canManage && (
                        <DropdownMenuItem onSelect={() => void changeTab("builder")}>
                          <ListChecksIcon aria-hidden="true" />
                          {t("formTabLabel")}
                        </DropdownMenuItem>
                      )}
                      {canDecide && (
                        <DropdownMenuItem onSelect={() => void changeTab("late")}>
                          <ClockCountdownIcon aria-hidden="true" />
                          {t("lateGrantsTab")}
                        </DropdownMenuItem>
                      )}
                      {canReview && (
                        <DropdownMenuItem onSelect={() => void changeTab("duplicates")}>
                          <CopyIcon aria-hidden="true" />
                          {t("duplicatesTab")}
                        </DropdownMenuItem>
                      )}
                      {canDecide && tab === "outbox" && sendTarget && !sendTarget.numbered && (
                        <DropdownMenuItem onSelect={() => void newDecisionWave(sendTarget.wave)}>
                          <PlusIcon aria-hidden="true" />
                          {t("newDecisionWave")}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                {canDecide && tab === "outbox" && sendTarget && sendLabel && (
                  <>
                    <Button
                      className="hidden sm:inline-flex"
                      disabled={sendTarget.count === 0}
                      onClick={() => setSendOpen(true)}
                    >
                      <PaperPlaneTiltIcon aria-hidden="true" />
                      {sendLabel}
                    </Button>
                    <IconButton
                      className="sm:hidden"
                      label={sendLabel}
                      disabled={sendTarget.count === 0}
                      onClick={() => setSendOpen(true)}
                    >
                      <PaperPlaneTiltIcon aria-hidden="true" />
                    </IconButton>
                  </>
                )}
              </>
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

        {canStats && Boolean(statsError) && (
          <ContextualError
            message={apiErrorText(statsError, t, t("couldNotLoadStatistics"))}
            onRetry={() => refetchStats()}
          />
        )}
        {canStats && stats?.counts_by_status && <StatsStrip stats={stats} />}

        {applicationTabs.length > 0 && (
          <>
            {canManage && (
              <TabsContent value="builder" className="space-y-4 pt-2">
                <div className="max-w-(--page-width-content) space-y-6">
                  {form ? (
                    <>
                      <MetadataCard
                        form={form}
                        onSaved={loadForm}
                        onDirtyChange={setMetadataDirty}
                      />
                      <QuestionsCard
                        form={form}
                        onSaved={loadForm}
                        onDirtyChange={setQuestionsDirty}
                      />
                      <ApplicationDangerZone onDelete={() => setDeleteOpen(true)} />
                    </>
                  ) : (
                    <EmptyState
                      title={t("metadataUnavailable")}
                      description={t("metadataUnavailableDesc")}
                    />
                  )}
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
            {canDecide && (
              <TabsContent value="late" className="space-y-4 pt-2">
                <LateGrantsTab id={id} />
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
  return <FunnelSummary funnel={applicationFunnel(stats)} className="rounded-xl border p-5" />;
}
