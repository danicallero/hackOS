"use client";

// Answer to a duplicate-application merge (H13, H54). The proposal email links
// here with #token=… (kept out of URLs and referrers). The page shows the
// merged application and both accounts; the visitor keeps one account (the
// other is deleted) or says the two applications are not theirs. A removal
// proposal (one application already accepted) only asks whether to delete the
// other account; with both accepted it asks which account to keep. Reading the proposal never changes anything; only the
// buttons POST a decision.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { type FieldValue, TemplateFieldControl } from "@/components/common/template-field-control";
import { Button } from "@/components/ui/button";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { groupApplicationFields } from "@/lib/application-field-groups";
import type { FormSection, TemplateField } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import { pickText, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Side = "first" | "second";

interface MergeView {
  status: string;
  kind: "merge" | "remove";
  application_name: string;
  you: Side;
  kept: Side | null;
  accounts: Array<{ side: Side; email: string }>;
  template: TemplateField[];
  sections: FormSection[];
  answers: Record<string, unknown>;
  submitted_at: string | null;
  expires_at: string | null;
}

type Decision = "merge" | "remove" | "keep_separate";

type Outcome =
  | { status: "merged" | "removed"; email: string; yours: boolean }
  | { status: "kept_separate" };

function DuplicateInner() {
  const token = useEmailLinkToken(useSearchParams().get("token"));
  const { t, language } = useLocale();
  const [view, setView] = useState<MergeView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [keep, setKeep] = useState<Side | null>(null);
  const [pending, setPending] = useState<Decision | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  // The link token is read from the fragment after the first render.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api
      .post<MergeView>("/api/applications/duplicate-merges/lookup", { token })
      .then((result) => {
        if (!active) return;
        setView(result);
        setKeep(result.kept ?? result.you);
      })
      .catch((err) => {
        if (active) setLoadError(apiErrorText(err, t, t("duplicateLoadFailed")));
      });
    return () => {
      active = false;
    };
  }, [token, t]);

  async function answer(decision: Decision) {
    if (!token || !view) return;
    setPending(decision);
    setActionError(null);
    idempotencyKey.current ??= crypto.randomUUID();
    try {
      await api.post(
        "/api/applications/duplicate-merges/decide",
        { token, decision, ...(decision === "keep_separate" ? {} : { keep }) },
        { headers: { "Idempotency-Key": idempotencyKey.current } },
      );
      setOutcome(
        decision === "keep_separate"
          ? { status: "kept_separate" }
          : {
              status: decision === "merge" ? "merged" : "removed",
              email: view.accounts.find((account) => account.side === keep)?.email ?? "",
              yours: keep === view.you,
            },
      );
    } catch (err) {
      // A different answer is a different request: never replay this key for it.
      idempotencyKey.current = null;
      setActionError(apiErrorText(err, t, t("duplicateMergeFailed")));
    } finally {
      setPending(null);
    }
  }

  if (outcome) {
    return (
      <AuthCard
        title={
          outcome.status === "merged"
            ? t("duplicateMergedTitle")
            : outcome.status === "removed"
              ? t("duplicateRemovedTitle")
              : t("duplicateKeptSeparateTitle")
        }
        description={
          outcome.status !== "kept_separate"
            ? t(outcome.status === "merged" ? "duplicateMergedDesc" : "duplicateRemovedDesc", {
                email: outcome.email,
              })
            : undefined
        }
        contentClassName="flex flex-col gap-2"
      >
        {/* The link holder's own account may be the one just deleted. */}
        {(outcome.status === "kept_separate" || outcome.yours) && (
          <Button asChild variant="outline" className="w-full">
            <Link href="/my-applications">{t("viewApplications")}</Link>
          </Button>
        )}
      </AuthCard>
    );
  }

  const error = loadError ?? (mounted && !token ? t("apiError_duplicate_merge_invalid") : null);
  if (error) {
    return (
      <AuthCard
        title={t("duplicateLinkProblemTitle")}
        description={<span role="alert">{error}</span>}
      >
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">{t("backToSignIn")}</Link>
        </Button>
      </AuthCard>
    );
  }

  if (!view) return <AuthLoading />;

  if (view.kind === "remove" && view.kept === null) {
    return (
      <AuthCard
        title={t("duplicateChoiceTitle")}
        description={view.application_name}
        contentClassName="space-y-6"
      >
        <AccountChoice accounts={view.accounts} keep={keep} onKeep={setKeep} />
        <Answer
          error={actionError}
          pending={pending}
          confirm="remove"
          confirmLabel={t("duplicateChoiceAction")}
          disabled={!keep}
          onAnswer={(decision) => void answer(decision)}
        />
      </AuthCard>
    );
  }

  if (view.kind === "remove") {
    return (
      <AuthCard
        title={t("duplicateRemovalTitle")}
        description={view.application_name}
        contentClassName="space-y-6"
      >
        <ul className="grid gap-2">
          {view.accounts.map((account) => (
            <li
              key={account.side}
              className={cn(
                "space-y-0.5 rounded-md border p-3 text-sm",
                account.side === view.kept ? "border-primary bg-primary/5" : "border-border",
              )}
            >
              <p className="break-all font-medium">{account.email}</p>
              <p className="text-muted-foreground">
                {account.side === view.kept
                  ? t("duplicateRemovalKept")
                  : t("duplicateRemovalDeleted")}
              </p>
            </li>
          ))}
        </ul>
        <Answer
          error={actionError}
          pending={pending}
          confirm="remove"
          confirmLabel={t("duplicateRemovalAction")}
          onAnswer={(decision) => void answer(decision)}
        />
      </AuthCard>
    );
  }

  const fields = view.template.filter((field) => view.answers[field.key] !== undefined);
  return (
    <AuthCard
      wide
      title={t("duplicateMergeTitle")}
      description={
        <>
          <p>{view.application_name}</p>
          {view.submitted_at && (
            <p>
              {t("duplicateSubmittedOn", {
                date: formatEventDate(view.submitted_at, language, "dateTime"),
              })}
            </p>
          )}
        </>
      }
      contentClassName="space-y-6"
    >
      <div className="space-y-4">
        {groupApplicationFields(fields, view.sections)
          .filter((group) => group.fields.length > 0)
          .map((group, index) => (
            <div
              key={group.section?.key ?? `ungrouped-${index}`}
              className="border-border space-y-4 border-t pt-5 first:border-t-0 first:pt-0"
            >
              {group.section && (
                <p className="type-section-title text-balance">
                  {pickText(group.section.title, language)}
                </p>
              )}
              {group.fields.map((field) =>
                field.kind === "file" ? (
                  <div key={field.key} className="space-y-1.5">
                    <p className="text-sm font-medium">{pickText(field.label, language)}</p>
                    <p className="text-muted-foreground text-sm break-all">
                      {String(view.answers[field.key])}
                    </p>
                  </div>
                ) : (
                  <TemplateFieldControl
                    key={field.key}
                    field={field}
                    hideHelpText
                    value={view.answers[field.key] as FieldValue | undefined}
                    disabled
                    onChange={() => undefined}
                    lang={language}
                  />
                ),
              )}
            </div>
          ))}
      </div>

      <AccountChoice
        accounts={view.accounts}
        keep={keep}
        onKeep={setKeep}
        className="border-border border-t pt-5"
      />

      <Answer
        error={actionError}
        pending={pending}
        confirm="merge"
        confirmLabel={t("duplicateMergeAction")}
        disabled={!keep}
        onAnswer={(decision) => void answer(decision)}
      />
    </AuthCard>
  );
}

/** The account to keep; the other one is deleted. */
function AccountChoice({
  accounts,
  keep,
  onKeep,
  className,
}: {
  accounts: MergeView["accounts"];
  keep: Side | null;
  onKeep: (side: Side) => void;
  className?: string;
}) {
  const { t } = useLocale();
  return (
    <fieldset className={cn("space-y-2", className)}>
      <legend className="float-left mb-2 w-full text-sm font-medium">
        {t("duplicateKeepAccountLabel")}
      </legend>
      <div className="clear-both grid gap-2">
        {accounts.map((account) => (
          <label
            key={account.side}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm",
              keep === account.side ? "border-primary bg-primary/5" : "border-border",
            )}
          >
            <input
              type="radio"
              name="keep"
              className="accent-primary shrink-0"
              checked={keep === account.side}
              onChange={() => onKeep(account.side)}
            />
            <span className="min-w-0 break-all">{account.email}</span>
          </label>
        ))}
      </div>
      <p className="text-muted-foreground text-sm">{t("duplicateOtherDeleted")}</p>
    </fieldset>
  );
}

/** The two answers: keep both separate, or go ahead with the proposal. */
function Answer({
  error,
  pending,
  confirm,
  confirmLabel,
  disabled = false,
  onAnswer,
}: {
  error: string | null;
  pending: Decision | null;
  confirm: "merge" | "remove";
  confirmLabel: string;
  disabled?: boolean;
  onAnswer: (decision: Decision) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button
          variant="outline"
          disabled={pending !== null}
          loading={pending === "keep_separate"}
          onClick={() => onAnswer("keep_separate")}
        >
          {t("duplicateKeepSeparateAction")}
        </Button>
        <Button
          disabled={pending !== null || disabled}
          loading={pending === confirm}
          onClick={() => onAnswer(confirm)}
        >
          {confirmLabel}
        </Button>
      </div>
    </>
  );
}

export default function DuplicateApplicationPage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <DuplicateInner />
    </Suspense>
  );
}
