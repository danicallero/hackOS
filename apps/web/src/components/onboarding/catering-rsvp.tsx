"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { FormActions } from "@/components/common/form-actions";
import { SectionCard } from "@/components/common/section-card";
import { JourneyDock } from "@/components/onboarding/journey/journey-dock";
import { JourneyCard } from "@/components/onboarding/journey/journey-stage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { rsvpSaveErrorKey, useRsvps } from "@/hooks/use-rsvps";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import {
  draftFromItems,
  isItemChanged,
  type RsvpAnswer,
  type RsvpDraft,
  type RsvpItem,
} from "@/lib/rsvp";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";

/** The onboarding step: its one action sits in the journey's dock and waits for every open answer. */
interface GuidedRsvp {
  submitLabel: string;
}

/**
 * Attendee RSVP editor: one row per open RSVP (yes / no / unsure). Used as an
 * editable section of My profile and as the onboarding RSVP step. Every answer
 * is optional; locked items are read-only.
 *
 * Integration points for the host page:
 * - `<CateringRsvpSection userId onDirtyChange onSaved />` fetches and saves on its own;
 *   show an explicit empty state when no activity is offered.
 * - `onSaved` runs after a successful save (refresh the session so
 *   `pendingProfileTasks` / the onboarding step re-evaluate).
 * - `<CateringRsvpForm items save .../>` is the controlled form for hosts that
 *   already hold the items (e.g. the onboarding flow).
 */
export function CateringRsvpSection({
  userId,
  onDirtyChange,
  onSaved,
  footer = true,
  actions,
  guided,
}: {
  userId: number;
  actions?: React.ReactNode;
  guided?: GuidedRsvp;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void | Promise<void>;
  /** Hosts that supply their own Save/Skip controls pass false and use `formId`. */
  footer?: boolean;
}) {
  const { items, loadError, reload, save } = useRsvps(userId);
  const { t } = useLocale();

  if (loadError && !items) {
    return <ContextualError message={t("couldNotLoadRsvps")} onRetry={reload} />;
  }
  if (!items) return <Skeleton className="h-24 w-full" />;
  if (items.length === 0)
    return (
      <>
        <EmptyState title={t("rsvpNoItems")} />
        {guided && (
          <JourneyDock
            primary={{ label: t("onboardingContinue"), onClick: () => void onSaved?.() }}
          />
        )}
      </>
    );
  // Remount on every stored list so the draft restarts from the stored answers.
  const version = items.map((i) => `${i.activityId}:${i.answer}:${i.locked}`).join(",");
  return (
    <CateringRsvpForm
      key={version}
      items={items}
      save={save}
      onDirtyChange={onDirtyChange}
      onSaved={onSaved}
      footer={footer}
      actions={actions}
      guided={guided}
    />
  );
}

/**
 * Self-contained variant for the onboarding step and My profile: reads the
 * signed-in user, fetches and saves `/api/me/rsvps`, renders its own Save with
 * the host's `actions` beside it, and shows an empty state without offered RSVPs.
 */
export function CateringRsvp({
  actions,
  onSaved,
  onDirtyChange,
}: {
  actions?: React.ReactNode;
  onSaved?: () => void | Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const me = useMe();
  if (!me) return null;
  return (
    <CateringRsvpSection
      userId={me.id}
      actions={actions}
      onSaved={onSaved}
      onDirtyChange={onDirtyChange}
    />
  );
}

export default CateringRsvp;

export function CateringRsvpForm({
  items,
  save,
  onDirtyChange,
  onSaved,
  footer = true,
  formId,
  actions,
  guided,
}: {
  items: readonly RsvpItem[];
  save: (items: readonly RsvpItem[], draft: RsvpDraft) => Promise<unknown>;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void | Promise<void>;
  footer?: boolean;
  formId?: string;
  /** Host buttons (Later / Skip / Continue) shown beside Save. */
  actions?: React.ReactNode;
  guided?: GuidedRsvp;
}) {
  const { t, language } = useLocale();
  const ownId = useId();
  const id = formId ?? ownId;
  const [draft, setDraft] = useState<RsvpDraft>(() => draftFromItems(items));
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const changed = useMemo(
    () => items.some((item) => isItemChanged(item, draft[item.activityId])),
    [items, draft],
  );
  useEffect(() => {
    onDirtyChange?.(changed);
    return () => onDirtyChange?.(false);
  }, [changed, onDirtyChange]);

  // The guided step finishes only once every open activity has an answer ("not sure" is one).
  const complete = items.every((item) => item.locked || draft[item.activityId].answer !== null);
  // Leaving through a progress marker submits too: an incomplete answer set stays, marked.
  const [missing, setMissing] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  function setAnswer(item: RsvpItem, answer: RsvpAnswer) {
    setDraft((current) => ({ ...current, [item.activityId]: { answer } }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSaveError(null);
    if (guided) {
      if (!complete) {
        setMissing(true);
        const first = items.find((item) => !item.locked && draft[item.activityId].answer === null);
        list.current
          ?.querySelector<HTMLElement>(`[data-activity="${first?.activityId}"] [role="radio"]`)
          ?.focus();
        return;
      }
      if (!changed) return void onSaved?.();
    }
    setPending(true);
    try {
      await save(items, draft);
      await onSaved?.();
      toast.success(t("rsvpSaved"), { compactTitle: t("toastSaveRsvps") });
    } catch (err) {
      // A stale-list error has already refreshed the shared list, remounting this form.
      const message = t(rsvpSaveErrorKey(err));
      setSaveError(message);
      toast.error(message, t("toastSaveRsvps"));
    } finally {
      setPending(false);
    }
  }

  const rows = (
    <div ref={list} className="divide-y divide-border/60">
      {byDay(items, language).map(({ day, label, items: dayItems }) => (
        <section key={day} className="py-3 first:pt-1 last:pb-1">
          <h3 className="type-label text-muted-foreground first-letter:uppercase">{label}</h3>
          <ul className="divide-y divide-border/60">
            {dayItems.map((item) => (
              <RsvpRow
                key={item.activityId}
                item={item}
                draft={draft[item.activityId]}
                disabled={pending}
                missing={missing && !item.locked && draft[item.activityId].answer === null}
                onAnswer={(answer) => setAnswer(item, answer)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
  if (guided)
    return (
      <form id={id} className="min-w-0 space-y-3" onSubmit={onSubmit} noValidate>
        {saveError && <ContextualError message={saveError} />}
        <JourneyCard className="py-2">{rows}</JourneyCard>
        <JourneyDock
          pending={pending}
          primary={{ label: guided.submitLabel, form: id, disabled: !complete }}
        />
      </form>
    );

  return (
    <form id={id} className="min-w-0" onSubmit={onSubmit} noValidate>
      <SectionCard
        footerClassName="justify-start"
        variant="plain"
        bodyClassName="pt-0"
        footer={
          footer ? (
            <FormActions
              pending={pending}
              state={saveError ? "error" : changed ? "unsaved" : "saved"}
              secondaryActions={actions}
            />
          ) : undefined
        }
      >
        {saveError && <ContextualError message={saveError} />}
        {rows}
      </SectionCard>
    </form>
  );
}

/** Activities grouped by their day in the event's timezone, in the order given. */
function byDay(items: readonly RsvpItem[], language: Language) {
  const days: { day: string; label: string; items: RsvpItem[] }[] = [];
  for (const item of items) {
    const label = formatEventDate(item.date, language, "weekdayDayMonthLong");
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ day: `${item.activityId}`, label, items: [item] });
  }
  return days;
}

function RsvpRow({
  item,
  draft,
  disabled,
  missing,
  onAnswer,
}: {
  item: RsvpItem;
  draft: RsvpDraft[number];
  disabled: boolean;
  /** The step was left through a progress marker while this one had no answer. */
  missing: boolean;
  onAnswer: (answer: RsvpAnswer) => void;
}) {
  const { t, language } = useLocale();
  const answers: RsvpAnswer[] = ["yes", "no", "unsure"];
  const labels: Record<RsvpAnswer, string> = {
    yes: t("rsvpYes"),
    no: t("rsvpNo"),
    unsure: t("rsvpUnsure"),
  };
  return (
    <li data-activity={item.activityId} className="space-y-2 py-3">
      <div className="flex items-baseline justify-between gap-x-3">
        <span className="min-w-0 font-medium text-sm wrap-anywhere">{item.name}</span>
        <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
          {formatEventDate(item.date, language, "clock")}
        </span>
      </div>
      {item.location && (
        <p className="text-muted-foreground -mt-1.5 text-sm wrap-anywhere">{item.location}</p>
      )}
      {item.description && (
        <p className="text-muted-foreground text-sm wrap-anywhere">{item.description}</p>
      )}
      <div
        role="radiogroup"
        aria-label={item.name}
        aria-invalid={missing || undefined}
        className="flex flex-wrap gap-2"
      >
        {answers.map((answer) => (
          <Choice
            key={answer}
            checked={draft.answer === answer}
            disabled={disabled || item.locked}
            onSelect={() => onAnswer(answer)}
          >
            {labels[answer]}
          </Choice>
        ))}
      </div>
      {missing && (
        <p role="alert" className="text-destructive text-sm">
          {t("rsvpUnanswered")}
        </p>
      )}
      <p className="text-muted-foreground text-xs">
        {item.locked
          ? t("rsvpClosed")
          : t("rsvpAnswerBy", { when: formatEventDate(item.closesAt, language, "dayMonthTime") })}
      </p>
    </li>
  );
}

function Choice({
  checked,
  disabled,
  onSelect,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      role="radio"
      aria-checked={checked}
      size="sm"
      variant={checked ? "default" : "outline"}
      disabled={disabled}
      onClick={onSelect}
    >
      {children}
    </Button>
  );
}
