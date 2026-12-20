"use client";

// H12/H15: draft, submit and view an application; confirm or decline a place
// only after the acceptance decision has been sent.
//
// Endpoints (applicant-only):
//   GET  /api/public/applications/:id          → an open form + current template
//   GET  /api/applications/:id/response         → my saved response + its form snapshot
//   PUT  /api/applications/:id/response          → create/update my draft
//   POST /api/applications/:id/response/submit   → submit (returns decision_sender)
//   POST /api/me/responses/:responseId/confirm   → confirm my place (H15)
//   POST /api/me/responses/:responseId/decline   → decline my place (H15)
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { WalletIcon } from "@phosphor-icons/react/dist/csr/Wallet";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { KeyFacts } from "@/components/common/record-layout";
import { SaveStatus } from "@/components/common/save-status";
import { SubmitButton } from "@/components/common/submit-button";
import { templateFieldId } from "@/components/common/template-field-control";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getFoodIntolerances, useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { enrichTemplate, withLogisticsSection } from "@/lib/application-form";
import { fieldErrorsFromApi, validationErrorSummary } from "@/lib/application-validation";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { onboardingAfterConfirm } from "@/lib/onboarding";
import type { SaveState } from "@/lib/save-state";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import {
  type ActionError,
  type FieldValue,
  isConfirmationExpiredError,
  type MutationKey,
  type MyResponseDetail,
  type PublicForm,
  seedApplicationValues,
} from "../lib";
import { ApplicationHeader } from "./application-header";
import {
  ApplicationAnswers,
  ApplicationFields,
  ApplicationTimeline,
  ReadOnlyAnswers,
} from "./application-sections";
import { ApplicationStatusActions } from "./application-status-actions";
import { useApplicationDraft } from "./use-application-draft";
import { useApplicationFieldValidation } from "./use-application-field-validation";
import { useWaitlistWithdraw } from "./use-waitlist-withdraw";
import {
  SubmissionNoticeModal,
  WaitlistAck,
  WaitlistFormNotice,
  WithdrawWaitlistModal,
} from "./waitlist-section";

export default function MyApplicationDetailPage() {
  const { t, language } = useLocale();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const router = useRouter();
  const { me, refresh } = useSessionContext();
  const lang: Language = language;
  const [form, setForm] = useState<PublicForm | null>(null);
  const [response, setResponse] = useState<MyResponseDetail | null>(null);
  const { intolerances } = useFoodIntolerances();
  const { sizes: shirtSizes } = useShirtSizes();
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [answerRevision, setAnswerRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acting, setActing] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [submissionNoticeOpen, setSubmissionNoticeOpen] = useState(false);
  const [waitlistAck, setWaitlistAck] = useState(false);
  const [joinedWaitlist, setJoinedWaitlist] = useState(false);
  const [decisionSender, setDecisionSender] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [responseError, setResponseError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const [confirmationExpired, setConfirmationExpired] = useState(false);
  const confirmKeyRef = useRef<MutationKey | null>(null);
  const declineKeyRef = useRef<MutationKey | null>(null);
  const latestAnswerRevision = useRef(0);
  const hasLocalEditsRef = useRef(false);

  // A background live-refresh shouldn't flash the whole page away — only
  // the very first load (before there's anything to show) should.
  const hasLoadedRef = useRef(false);
  const formRef = useRef<PublicForm | null>(null);
  const responseRef = useRef<MyResponseDetail | null>(null);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  // Mirror the API's enrichment so shirt-size + dietary fields render in the form
  // (participant/mentor) rather than being pulled silently from the profile (H12).
  // The owned response carries the immutable template version used for its
  // answers, so the form stays readable after the public application closes.
  const template =
    response?.template ??
    (form
      ? enrichTemplate(
          form.ask_shirt_size,
          form.ask_food_intolerances,
          form.template,
          intolerances,
          shirtSizes,
        )
      : []);
  const { validateFields, fieldErrors, setFieldErrors, validateOnBlur } =
    useApplicationFieldValidation({
      applicationId: id,
      template,
      values,
      t,
      language: lang,
    });

  const load = useCallback(async () => {
    if (!hasLoadedRef.current) setLoading(true);
    // The public form (template) is only served while the window is open; a
    // closed form 404s but the applicant may still have a response to view. The
    // intolerance dictionary feeds the dietary field for participant/mentor forms.
    const [formRes, respRes, intolRes] = await Promise.allSettled([
      api.get<PublicForm>(`/api/public/applications/${id}`, { credentials: "include" }),
      api.get<MyResponseDetail>(`/api/applications/${id}/response`),
      getFoodIntolerances(),
    ]);
    const nextForm = formRes.status === "fulfilled" ? formRes.value : formRef.current;
    const nextResponse = respRes.status === "fulfilled" ? respRes.value : responseRef.current;
    if (formRes.status === "fulfilled") formRef.current = formRes.value;
    else if (isNotFoundError(formRes.reason)) formRef.current = null;
    if (respRes.status === "fulfilled") {
      const previousResponse = responseRef.current;
      responseRef.current = respRes.value;
      if (respRes.value.status === "expired") {
        setConfirmationExpired(true);
      } else if (
        respRes.value.status !== "accepted" ||
        previousResponse?.confirmation_expires_at !== respRes.value.confirmation_expires_at
      ) {
        setConfirmationExpired(false);
      }
    } else if (isNotFoundError(respRes.reason)) {
      responseRef.current = null;
      setConfirmationExpired(false);
    }

    const nextFormError =
      formRes.status === "rejected" && !isNotFoundError(formRes.reason)
        ? apiErrorText(formRes.reason, tRef.current, tRef.current("couldNotLoadApplication"))
        : null;
    const nextResponseError =
      respRes.status === "rejected" && !isNotFoundError(respRes.reason)
        ? apiErrorText(respRes.reason, tRef.current, tRef.current("couldNotLoadApplication"))
        : null;
    const nextIntolerancesError =
      intolRes.status === "rejected"
        ? apiErrorText(intolRes.reason, tRef.current, tRef.current("couldNotLoadApplication"))
        : null;
    setFormError(nextFormError);
    setResponseError(nextResponseError);
    setLoadError(
      nextFormError ??
        nextResponseError ??
        (formRef.current || responseRef.current ? nextIntolerancesError : null),
    );
    setForm(formRef.current);
    setResponse(responseRef.current);
    // Seed answers from the saved response, then prefill the appended shirt-size
    // and dietary fields from the profile so the applicant doesn't re-enter data
    // the API already knows (H12). Saved values always win over the profile.
    const seeded = seedApplicationValues(nextResponse, nextForm, me);
    // A reload can race with typing (for example, after a session refresh).
    // Keep local answers and their save state until their autosave catches up.
    if (!hasLocalEditsRef.current) {
      setValues(seeded);
      setSaveState("saved");
    }
    // Background reloads (session refresh, live updates) must not wipe the
    // highlights of fields the applicant still has to fix.
    if (!hasLoadedRef.current) setFieldErrors({});
    hasLoadedRef.current =
      hasLoadedRef.current ||
      formRes.status === "fulfilled" ||
      respRes.status === "fulfilled" ||
      intolRes.status === "fulfilled";
    setLoading(false);
  }, [id, me, setFieldErrors]);

  useEffect(() => {
    load();
  }, [load]);

  // Soft, in-place refresh instead of a hard reload when staff decides on
  // this application elsewhere — but never while the answers are editable,
  // since `load` reseeds `values` from the server and would silently
  // discard an in-progress draft (it's only saved client-side until
  // "Save draft"/submit).
  const editableRef = useRef(false);
  useLiveReload(domainScope(SSE_TOPICS.APPLICATIONS), [EVENTS.DOMAIN_CHANGED], () => {
    if (!editableRef.current) void load();
  });

  const status = confirmationExpired ? "expired" : response?.status; // already masked by the API
  const timelineResponse =
    confirmationExpired && response ? { ...response, status: "expired" } : response;
  // Closed forms can still render the saved snapshot. The public form endpoint
  // is available after close only for invitees or a returned draft with
  // allow_resubmit_after_close, so editing/submitting remains server-gated.
  const editable = !!form && !formError && !responseError && (!response || status === "draft");
  // editableRef mirrors the editable state so the live-refresh effect can read it
  // without adding editable to its dependency array (which would cause thrashing).
  useEffect(() => {
    editableRef.current = editable;
  }, [editable]);
  // Accepted + decision sent (the API only unmasks to 'accepted' once sent) means
  // the applicant now holds a confirmation window (H15).
  const canConfirm = status === "accepted" && !responseError;
  // H12: the form endpoint 404s once the window ends and no bypass applies.
  const closed =
    status === "draft" &&
    !form &&
    !formError &&
    !!response?.close_at &&
    new Date(response.close_at) <= new Date();
  // H11/H12: the form has no places left. Staff-returned drafts are not a new
  // application for a place, so they keep the normal wording.
  const joiningWaitlist =
    editable && form?.waitlist_enabled === true && !response?.allow_resubmit_after_close;

  function setValue(key: string, value: FieldValue) {
    hasLocalEditsRef.current = true;
    latestAnswerRevision.current += 1;
    setAnswerRevision(latestAnswerRevision.current);
    setSaveState("unsaved");
    setActionError(null);
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const {
    saveDraft: handleSaveDraft,
    discardDraft,
    discarding,
  } = useApplicationDraft({
    applicationId: id,
    formOpen: Boolean(form),
    response,
    responseError,
    editable,
    values,
    answerRevision,
    latestAnswerRevision,
    hasLocalEdits: hasLocalEditsRef,
    saveState,
    saving,
    t,
    setResponse,
    setValues,
    setSaving,
    setSaveState,
    setActionError,
  });

  const {
    open: withdrawOpen,
    setOpen: setWithdrawOpen,
    withdrawing,
    withdraw,
  } = useWaitlistWithdraw({
    applicationId: id,
    response,
    t,
    reload: load,
    setActionError,
  });

  async function handleSubmit() {
    if (!validateFields()) {
      toast.warning(t("fillRequiredFields"), { compactTitle: t("submitApplication") });
      return;
    }
    setSubmitting(true);
    setSaveState("saving");
    setActionError(null);
    try {
      // Persist the latest values first so a brand-new response exists to submit.
      await api.put<MyResponseDetail>(`/api/applications/${id}/response`, { responses: values });
      // Sensitive/logistics data lives on the user row. It's now filled in the
      // form itself (enriched fields), so lift shirt size + dietary data from the
      // answers — falling back to the profile if a field wasn't shown (H12).
      const foodIds = Array.isArray(values.food_intolerances)
        ? (values.food_intolerances as string[]).map(Number)
        : (me?.foodIntolerances ?? []);
      const res = await api.post<{
        response: MyResponseDetail;
        decision_sender: string;
      }>(`/api/applications/${id}/response/submit`, {
        responses: values,
        food_intolerances: foodIds,
        food_intolerance_notes:
          typeof values.food_intolerance_notes === "string"
            ? values.food_intolerance_notes
            : (me?.foodIntoleranceNotes ?? null),
        shirt_size:
          typeof values.shirt_size === "string" && values.shirt_size
            ? values.shirt_size
            : (me?.shirtSize ?? null),
        waitlist_ack: joiningWaitlist && waitlistAck,
      });
      setResponse(res.response);
      hasLocalEditsRef.current = false;
      setValues(res.response.responses ?? {});
      await refresh();
      setFieldErrors({});
      setSaveState("saved");
      setActionError(null);
      setDecisionSender(res.decision_sender);
      setJoinedWaitlist(res.response.status === "waitlist");
      setSubmissionNoticeOpen(true);
      toast.success(
        res.response.status === "waitlist" ? t("waitlistJoinedToast") : t("applicationSubmitted"),
        {
          compactTitle:
            res.response.status === "waitlist" ? t("joinWaitlist") : t("submitApplication"),
        },
      );
    } catch (err) {
      setSaveState("error");
      // The form turned into a waitlist while it was being filled in: show the
      // warning and ask again instead of joining a list nobody was told about.
      if (err instanceof ApiError && err.code === "waitlist_required") void load();
      if (err instanceof ApiError) {
        const nextErrors = fieldErrorsFromApi(err, t, template, lang);
        setFieldErrors(nextErrors);
        const firstInvalid = template.find((field) => nextErrors[field.key]);
        if (firstInvalid) {
          requestAnimationFrame(() => {
            document.getElementById(templateFieldId(firstInvalid.key, id))?.focus();
          });
        }
        const summary = validationErrorSummary(nextErrors, template, lang);
        const isTemplateValidation = err.code === "validation_error";
        showErrorToast(err, t("couldNotSubmitApplication"), {
          ...(summary
            ? {
                description: summary,
                duration: 12_000,
                autopilot: { expand: 0, collapse: 0 },
              }
            : !isTemplateValidation
              ? {
                  description: apiErrorText(err, t, t("couldNotSubmitApplication")),
                  duration: 12_000,
                  autopilot: { expand: 0, collapse: 0 },
                  action: { label: t("retry"), onClick: () => void handleSubmit() },
                }
              : undefined),
          compactTitle: t("submitApplication"),
        });
        if (!isTemplateValidation) {
          setActionError({
            action: "submit",
            message: apiErrorText(err, t, t("couldNotSubmitApplication")),
          });
        }
      } else {
        setActionError({ action: "submit", message: t("couldNotSubmitApplication") });
        showErrorToast(err, t("couldNotSubmitApplication"), {
          compactTitle: t("submitApplication"),
        });
      }
    } finally {
      setSubmitting(false);
    }
  }
  async function handleConfirm() {
    if (!response) return;
    setActing(true);
    setActionError(null);
    try {
      if (
        !confirmKeyRef.current ||
        confirmKeyRef.current.responseId !== response.id ||
        confirmKeyRef.current.status !== response.status
      ) {
        confirmKeyRef.current = {
          responseId: response.id,
          status: response.status,
          key: crypto.randomUUID(),
        };
      }
      await api.post(`/api/me/responses/${response.id}/confirm`, undefined, {
        headers: { "Idempotency-Key": confirmKeyRef.current.key },
      });
      toast.success(t("placeConfirmedSeeYou"), { compactTitle: t("confirmPlace") });
      // H15: a confirmed place unlocks onboarding; offer it right away instead of
      // leaving the share card and profile steps for a later sign-in.
      await refresh();
      const journey = me ? await onboardingAfterConfirm(me, `/my-applications/${id}`) : null;
      if (journey) return void router.push(journey);
      await load();
    } catch (err) {
      if (isConfirmationExpiredError(err)) {
        setConfirmationExpired(true);
        await load();
      } else {
        setActionError({
          action: "confirm",
          message: apiErrorText(err, t, t("couldNotConfirmPlace")),
        });
      }
    } finally {
      setActing(false);
    }
  }

  async function handleDecline() {
    if (!response) return;
    setActing(true);
    setActionError(null);
    try {
      if (
        !declineKeyRef.current ||
        declineKeyRef.current.responseId !== response.id ||
        declineKeyRef.current.status !== response.status
      ) {
        declineKeyRef.current = {
          responseId: response.id,
          status: response.status,
          key: crypto.randomUUID(),
        };
      }
      await api.post(`/api/me/responses/${response.id}/decline`, undefined, {
        headers: { "Idempotency-Key": declineKeyRef.current.key },
      });
      toast.success(t("placeReleasedMsg"), { compactTitle: t("toastReleasePlace") });
      setReleaseOpen(false);
      await load();
    } catch (err) {
      setActionError({
        action: "decline",
        message: apiErrorText(err, t, t("couldNotReleasePlace")),
      });
    } finally {
      setActing(false);
    }
  }

  function retryAction() {
    if (!actionError) return;
    if (actionError.action === "save") return void handleSaveDraft();
    if (actionError.action === "submit") return void handleSubmit();
    if (actionError.action === "confirm") return void handleConfirm();
    if (actionError.action === "withdraw") return void withdraw();
    return void handleDecline();
  }

  if (loading) {
    return (
      <PageLayout aria-busy="true" width="reading">
        <PageHeader
          context={<BackLink href="/my-applications" label={t("myApplications")} />}
          title={t("tabApplication")}
        />
        <div role="status" className="space-y-4">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-5 w-2/3 max-w-md" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-52 rounded-lg" />
        </div>
      </PageLayout>
    );
  }

  const retry = () => void load();

  // Neither an open form nor an existing response — nothing to show.
  if (!form && !response) {
    return loadError ? (
      <PageLayout width="reading">
        <PageHeader
          context={<BackLink href="/my-applications" label={t("myApplications")} />}
          title={t("tabApplication")}
        />
        <ContextualError message={loadError} onRetry={retry} />
      </PageLayout>
    ) : (
      <PageState
        title={t("applicationNotOpenTitle")}
        description={t("applicationNotOpenDesc")}
        back={{ href: "/my-applications", label: t("myApplications") }}
      />
    );
  }

  const title = form?.name ?? response?.application_name ?? t("yourApplicationFallback");
  // The form's introduction guides filling it in; once answers are locked it is noise.
  const description = editable
    ? (form?.description ?? response?.application_description ?? undefined)
    : undefined;
  const asksForLogistics = Boolean(
    response?.ask_shirt_size ||
      response?.ask_food_intolerances ||
      form?.ask_shirt_size ||
      form?.ask_food_intolerances,
  );

  return (
    <PageLayout width="reading">
      <ApplicationHeader
        title={title}
        description={description}
        status={status}
        closed={closed}
        waitlist={joiningWaitlist}
        canDiscard={response?.can_delete_draft === true && status === "draft"}
        disabled={submitting}
        discarding={discarding}
        onDiscard={async () => {
          await discardDraft();
          router.replace("/my-applications");
        }}
        meta={
          response?.submitted_at ? (
            <KeyFacts>
              {t("submittedOnPrefix", {
                date: formatEventDate(response.submitted_at, language, "dateTime"),
              })}
            </KeyFacts>
          ) : undefined
        }
        primaryAction={
          status === "confirmed" ? (
            <Button asChild>
              <Link href="/settings/profile?tab=wallet">
                <WalletIcon aria-hidden="true" />
                {t("viewTicket")}
              </Link>
            </Button>
          ) : undefined
        }
        secondaryActions={
          status === "confirmed" ? (
            <Button variant="outline" onClick={() => setReleaseOpen(true)} disabled={acting}>
              <XCircleIcon aria-hidden="true" />
              {t("cantAttendRelease")}
            </Button>
          ) : undefined
        }
      />

      {loadError && <ContextualError message={loadError} onRetry={retry} />}

      {joiningWaitlist && <WaitlistFormNotice />}

      <ApplicationTimeline response={timelineResponse} />

      <ApplicationStatusActions
        response={response}
        status={status}
        canConfirm={canConfirm}
        acting={acting || withdrawing}
        actionError={actionError}
        onConfirm={() => void handleConfirm()}
        onOpenRelease={() => setReleaseOpen(true)}
        onOpenWithdraw={() => setWithdrawOpen(true)}
        onRetry={retryAction}
      />

      <PageSection
        prominent
        title={response?.submitted_at ? t("yourSubmittedAnswers") : t("yourAnswers")}
      >
        <div className="space-y-(--space-within-section)">
          {actionError && (actionError.action === "save" || actionError.action === "submit") && (
            <ContextualError message={actionError.message} onRetry={retryAction} />
          )}

          {template.length > 0 && !editable ? (
            <ApplicationAnswers
              template={template}
              sections={withLogisticsSection(
                response?.sections ?? form?.sections ?? [],
                asksForLogistics,
              )}
              values={values}
            />
          ) : template.length > 0 ? (
            <ApplicationFields
              applicationId={id}
              template={template}
              sections={withLogisticsSection(
                response?.sections ?? form?.sections ?? [],
                asksForLogistics,
              )}
              values={values}
              fieldErrors={fieldErrors}
              disabled={!editable || discarding}
              onChange={setValue}
              onBlur={validateOnBlur}
            />
          ) : form || response?.template ? (
            // An empty saved template is still a valid form snapshot.
            <EmptyState inline title={t("formHasNoQuestions")} />
          ) : (
            // No template available (closed form): show stored answers read-only.
            <ReadOnlyAnswers responses={response?.responses ?? {}} />
          )}
          {editable && (
            <div>
              <div className="flex w-full flex-wrap items-center gap-2">
                {joiningWaitlist && (
                  <WaitlistAck
                    checked={waitlistAck}
                    disabled={submitting}
                    onChange={setWaitlistAck}
                  />
                )}
                <SaveStatus
                  state={saving || submitting ? "saving" : saveState}
                  showIcon={!saving && !submitting}
                  className="mr-auto"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveDraft}
                  disabled={saving || submitting || discarding}
                  className="w-full sm:w-auto"
                  loading={saving}
                >
                  {t("saveDraft")}
                </Button>
                <SubmitButton
                  type="button"
                  onClick={handleSubmit}
                  pending={submitting}
                  disabled={
                    saving ||
                    discarding ||
                    me?.emailVerified !== true ||
                    (joiningWaitlist && !waitlistAck)
                  }
                  className="w-full sm:w-auto"
                >
                  {joiningWaitlist ? t("joinWaitlist") : t("submitApplication")}
                </SubmitButton>
              </div>
            </div>
          )}
        </div>
      </PageSection>

      <AlertModal
        open={releaseOpen}
        onOpenChange={setReleaseOpen}
        title={t("releaseYourPlace")}
        description={t("releaseYourPlaceDesc")}
        cancelLabel={t("keepMyPlace")}
        confirmLabel={t("yesReleaseMyPlace")}
        destructive
        pending={acting}
        onConfirm={handleDecline}
      >
        <p className="text-muted-foreground text-pretty text-sm">{t("releaseCantBeUndone")}</p>
      </AlertModal>

      <WithdrawWaitlistModal
        open={withdrawOpen}
        pending={withdrawing}
        onOpenChange={setWithdrawOpen}
        onConfirm={withdraw}
      />

      <SubmissionNoticeModal
        open={submissionNoticeOpen}
        waitlist={joinedWaitlist}
        sender={decisionSender}
        onOpenChange={setSubmissionNoticeOpen}
      />
    </PageLayout>
  );
}
