"use client";

import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { LoadFailure } from "@/components/common/load-failure";
import { JourneyDock } from "@/components/journey/journey-dock";
import { JourneyPage } from "@/components/journey/journey-stage";
import type { StepProps } from "@/components/onboarding/onboarding-steps";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";

/** Where the person is in a step of several pages. */
export interface Guide {
  part: string;
  index: number;
  /** The closing page, which asks nothing. */
  last: number;
  go: (part: string) => void;
  next: () => void;
}

export type GuidedStepProps = StepProps & { guide: Guide };

/** One write at a time, with its failure told on the page that asked for it. */
export function useGuideAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function run(work: () => Promise<unknown>, then?: () => void) {
    setBusy(true);
    setError(null);
    try {
      if ((await work()) !== false) then?.();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }
  /** For leaving the page: whether the work ended well. */
  async function saved(work: () => Promise<unknown>) {
    let done = false;
    await run(work, () => {
      done = true;
    });
    return done;
  }
  return { busy, error, run, saved };
}

function PageNotes({ error, moved }: { error: unknown; moved: boolean }) {
  const { t } = useLocale();
  if (error) return <ContextualError message={apiErrorText(error, t, t("changesNotSaved"))} />;
  return moved ? <ContextualError message={t("guideChangedElsewhere")} /> : null;
}

interface PageState {
  busy: boolean;
  error: unknown;
  /** The profile changed elsewhere, so nothing was decided. */
  moved: boolean;
}

export function GuideLoading({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: unknown;
  onRetry: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  return (
    <JourneyPage title={title} waiting={!error}>
      {error ? (
        <LoadFailure title={t("couldNotLoadPublicProfile")} error={error} onRetry={onRetry} />
      ) : (
        <Spinner className="size-5" label={t("loading")} />
      )}
    </JourneyPage>
  );
}

export interface GuideAnswer {
  id: string;
  label: string;
  effect: string;
  onChoose: () => void;
}

/** Whether to do it at all. */
export function GuideAsk({
  title,
  points,
  answers,
  later,
  state,
}: {
  title: string;
  points: React.ReactNode;
  answers: readonly GuideAnswer[];
  /** Undefined where "no" already is the way out. */
  later?: () => void;
  state: PageState;
}) {
  const { t } = useLocale();
  const [chosen, setChosen] = useState<string | null>(null);
  const answer = answers.find(({ id }) => id === chosen);
  return (
    <JourneyPage title={title}>
      <div className="space-y-(--space-within-section)">
        {points}
        <RadioGroup
          label={title}
          required
          variant="card"
          size="lg"
          value={chosen}
          onValueChange={setChosen}
          disabled={state.busy}
        >
          {answers.map(({ id, label, effect }) => (
            <RadioOption key={id} value={id} label={label} description={effect} />
          ))}
        </RadioGroup>
        <PageNotes {...state} />
      </div>
      <JourneyDock
        pending={state.busy}
        exits={later ? [{ label: t("onboardingLater"), onClick: later }] : []}
        primary={{
          label: t("onboardingContinue"),
          disabled: !answer,
          onClick: () => answer?.onChoose(),
        }}
      />
    </JourneyPage>
  );
}

/** One page of questions, or the closing page, whose button is the only one that publishes. */
export function GuidePage({
  guide,
  title,
  lead,
  primary,
  onPrimary,
  later,
  state,
  children,
}: {
  guide: Guide;
  title: MessageKey;
  lead?: MessageKey;
  primary: string;
  onPrimary: () => void;
  later?: () => void;
  state: PageState;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const formId = useId();
  const closing = guide.index === guide.last;
  const questions = guide.last - 1;
  const body = (
    <>
      {children}
      <PageNotes {...state} />
    </>
  );
  return (
    <JourneyPage
      title={t(title)}
      lead={lead && t(lead)}
      question={
        closing || questions === 1
          ? undefined
          : t("onboardingQuestionOf", { n: guide.index, total: questions })
      }
    >
      {closing ? (
        <div className="space-y-(--space-within-section)">{body}</div>
      ) : (
        <form
          noValidate
          id={formId}
          className="space-y-(--space-within-section)"
          onSubmit={(event) => {
            event.preventDefault();
            if (!state.busy) onPrimary();
          }}
        >
          {body}
        </form>
      )}
      <JourneyDock
        pending={state.busy}
        exits={later ? [{ label: t("onboardingLater"), onClick: later }] : []}
        // The closing page is no form: neither Enter nor the save shortcut may publish.
        primary={
          closing ? { label: primary, onClick: onPrimary } : { label: primary, form: formId }
        }
      />
    </JourneyPage>
  );
}
