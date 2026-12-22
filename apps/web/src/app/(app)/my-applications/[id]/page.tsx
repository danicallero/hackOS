"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
// H12, H15: a place can only be confirmed or declined after the acceptance decision has been sent.
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { SaveStatus } from "@/components/common/save-status";
import { SubmitButton } from "@/components/common/submit-button";
import { templateFieldId } from "@/components/common/template-field-control";
import { Button } from "@/components/ui/button";
import { getFoodIntolerances, useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { enrichTemplate, withLogisticsSection } from "@/lib/application-form";
import { fieldErrorsFromApi, validationErrorSummary } from "@/lib/application-validation";
import { useLocale } from "@/lib/i18n";
import {
  type ActionError,
  type FieldValue,
  isConfirmationExpiredError,
  type MutationKey,
  type MyResponseDetail,
  type PublicForm,
  seedApplicationValues,
} from "@/lib/my-applications";
import { onboardingAfterConfirm } from "@/lib/onboarding";
import type { SaveState } from "@/lib/save-state";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { ApplicationHeader } from "./application-header";
import { ApplicationLoading } from "./application-loading";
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
  SubmissionNotice,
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
  const [submissionNotice, setSubmissionNotice] = useState(false);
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

  // Only the first load may blank the page; live refreshes keep it on screen.
  const hasLoadedRef = useRef(false);
  const formRef = useRef<PublicForm | null>(null);
  const responseRef = useRef<MyResponseDetail | null>(null);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  // H12: mirrors the API's enrichment so the applicant sees these fields instead of having them
  // filled silently from the profile. The owned response carries its immutable template version, so
  // it stays readable after the public application closes.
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
    // The public form 404s once closed, but the applicant may still have a response to view.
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
    // H12: saved answers win over profile data.
    const seeded = seedApplicationValues(nextResponse, nextForm, me);
    // A reload can race with typing (e.g. after a session refresh): keep local answers until
    // autosave catches up.
    if (!hasLocalEditsRef.current) {
      setValues(seeded);
      setSaveState("saved");
    }
    // Background reloads must not wipe the highlights of fields still to be fixed.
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

  const status = confirmationExpired ? "expired" : response?.status;
  const timelineResponse =
    confirmationExpired && response ? { ...response, status: "expired" } : response;
  // The public form stays available after close only to invitees or a returned draft with
  // allow_resubmit_after_close; the server gates editing and submitting.
  const editable = !!form && !formError && !responseError && (!response || status === "draft");
  // No live refresh while editable: `load` reseeds `values` and would discard an unsaved draft.
  useLiveReload(domainScope(SSE_TOPICS.APPLICATIONS), [EVENTS.DOMAIN_CHANGED], () =>
    editable ? undefined : load(),
  );
  // H15: the API only unmasks 'accepted' once the decision is sent.
  const canConfirm = status === "accepted" && !responseError;
  // H12: the form endpoint 404s once the window ends and no bypass applies.
  const closed =
    status === "draft" &&
    !form &&
    !formError &&
    !!response?.close_at &&
    new Date(response.close_at) <= new Date();
  // H11, H12: a staff-returned draft is not a new request for a place, so it keeps the normal
  // wording.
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
      // A brand-new response must exist before it can be submitted.
      await api.put<MyResponseDetail>(`/api/applications/${id}/response`, { responses: values });
      // H12: shirt size and dietary data live on the user row; fall back to the profile for fields
      // that were not shown.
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
      setSubmissionNotice(true);
    } catch (err) {
      setSaveState("error");
      // H11: the form became a waitlist mid-fill; reload so nobody joins one without being warned.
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
      // H15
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

  if (loading) return <ApplicationLoading />;

  const retry = () => void load();

  if (!form && !response) {
    return loadError ? (
      <PageLayout width="content">
        <PageHeader
          context={<BackLink href="/my-applications" label={t("myApplications")} />}
          title={t("tabApplication")}
        />
        <LoadFailure title={t("couldNotLoadApplication")} error={loadError} onRetry={retry} />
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
  // The introduction only guides filling in the form.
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
    <PageLayout width="content">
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
        submittedAt={response?.submitted_at ?? null}
        confirmed={status === "confirmed"}
        releasing={acting}
        onRelease={() => setReleaseOpen(true)}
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

      {submissionNotice && (joinedWaitlist ? status === "waitlist" : status !== "draft") && (
        <SubmissionNotice waitlist={joinedWaitlist} sender={decisionSender} />
      )}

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
            <EmptyState art="document" inline title={t("formHasNoQuestions")} />
          ) : (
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
    </PageLayout>
  );
}
