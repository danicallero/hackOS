"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { JudgingPlannerData, PastEditionShape } from "@hackos/shared/judging-plan";
import { resolveRoom } from "@hackos/shared/localized-text";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useLiveReload } from "@/hooks/use-live-reload";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { applyJudgingPlan, getJudgingPlanner, getPastJudging } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { PastYears } from "./past-years";
import { type PlanEditing, QueueDetail } from "./plan-detail";
import { PlanFields } from "./plan-fields";
import { PlanList } from "./plan-list";
import {
  activeGuess,
  addTrialQueue,
  addTrialRoom,
  backToGuess,
  changesToApply,
  dayInput,
  EMPTY_PLAN,
  editQueue,
  eventChanges,
  hasPlan,
  hidesGuess,
  isNameTaken,
  leaveRoom,
  moveRoom,
  newQueueName,
  newRoomName,
  type PlanDraft,
  type PlanView,
  planFromPast,
  planView,
  removeTrial,
  rename,
  setRoomCount,
  suggestRooms,
  withDoorPlaces,
  withoutApplied,
} from "./plan-model";
import { PlanReview } from "./plan-review";
import { type Luck, PlanSimulation } from "./plan-simulation";
import { PlanTechnical } from "./plan-technical";
import { planAnswer, usePlanTime } from "./plan-text";
import { TrialMark } from "./trial-mark";
import { useDoorAdvice } from "./use-door-advice";
import { usePastYears } from "./use-past-years";
import { useSimulatedDays } from "./use-simulated-days";

/** H29, H39, H46: rooms, queues and end time of the judging, tried out before touching the event. */

const EVENTS_THAT_CHANGE_IT = [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED];

export function JudgingPlanPanel({ actionHost }: { actionHost: HTMLElement | null }) {
  const { t } = useLocale();
  const [data, setData] = useState<JudgingPlannerData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setData(await getJudgingPlanner());
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useLiveReload(REALTIME_SCOPES.QUEUE, EVENTS_THAT_CHANGE_IT, load);

  // A failed reload keeps the plan on screen; the next event tries again.
  if (data)
    return <Workspace key={data.eventKey} data={data} reload={load} actionHost={actionHost} />;
  if (error)
    return <LoadFailure title={t("judgingPlanCouldNotLoad")} error={error} onRetry={load} />;
  return (
    <SkeletonRegion>
      <SkeletonRows rows={8} meta />
    </SkeletonRegion>
  );
}

/** The queues of the earlier edition the plan starts from. */
function usePastJudging(source: string | null) {
  const { t } = useLocale();
  const [past, setPast] = useState<{ source: string; shape: PastEditionShape } | null>(null);
  useEffect(() => {
    if (!source) return;
    let current = true;
    getPastJudging(source).then(
      (shape) => {
        if (current) setPast({ source, shape });
      },
      (err) => {
        if (current) showErrorToast(err, t("judgingPlanCouldNotLoad"));
      },
    );
    return () => {
      current = false;
    };
  }, [source, t]);
  return past?.source === source ? past.shape : null;
}

const roomsKey = (view: PlanView) =>
  JSON.stringify(view.queues.map((queue) => [queue.id, queue.rooms.length]));

function PlanAnswer({ view }: { view: PlanView }) {
  const { t } = useLocale();
  const time = usePlanTime(view.origin);
  const { tone, text } = planAnswer(view, t, time);
  return (
    <p role="status" data-plan-answer="" className="type-section-title text-balance">
      {tone === "neutral" ? (
        text
      ) : (
        <StatusBadge tone={tone} className="items-start text-inherit [&>span:first-child]:mt-1.5">
          <span>{text}</span>
        </StatusBadge>
      )}
    </p>
  );
}

function Workspace({
  data,
  reload,
  actionHost,
}: {
  data: JudgingPlannerData;
  reload: () => Promise<void>;
  actionHost: HTMLElement | null;
}) {
  const { t, language } = useLocale();
  const [stored, setDraft] = usePersistedState<PlanDraft>(
    `judging-plan:${data.eventKey}`,
    EMPTY_PLAN,
    { storage: "local" },
  );
  // A plan stored by an earlier version may lack the newer fields.
  const draft = useMemo(() => ({ ...EMPTY_PLAN, ...stored }), [stored]);
  const past = usePastJudging(draft.source);
  const [selection, setSelection] = useState<number | null>(null);
  const detail = useOverlayPresence(selection);
  const [reviewing, setReviewing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [luck, setLuck] = useState<Luck>({ late: 20, missing: 0 });
  const days = useSimulatedDays();

  const roomName = useCallback((number: number) => t("judgingPlanRoomName", { number }), [t]);
  const pastYears = usePastYears(data.pastEditions);
  const guess = useMemo(
    () =>
      activeGuess(
        data,
        pastYears.years.map((year) => year.past),
      ),
    [data, pastYears.years],
  );
  const viewOf = useCallback(
    (own: PlanDraft) =>
      planView(data, past, own, (room) => resolveRoom(room, language).name, guess),
    [data, past, language, guess],
  );
  const view = useMemo(() => viewOf(draft), [viewOf, draft]);
  const suggested = useMemo(() => {
    const own = suggestRooms(draft, data, view, roomName);
    return { draft: own, view: viewOf(own) };
  }, [draft, data, view, roomName, viewOf]);
  const typed = useMemo(
    () =>
      new Set(data.queues.flatMap(({ id }) => (draft.queues[id]?.teams === undefined ? [] : id))),
    [data, draft],
  );
  const time = usePlanTime(view.origin);
  // Offered only to a plan that lacks rooms: one with rooms to spare is a choice.
  const missingRooms = [...view.plan.queues].some(
    ([id, own]) =>
      own.roomsNeeded !== null &&
      own.roomsNeeded > (view.queues.find((queue) => queue.id === id)?.rooms.length ?? 0),
  );
  const same = roomsKey(view) === roomsKey(suggested.view);
  const change = (next: (current: PlanDraft) => PlanDraft) =>
    setDraft((current) => next({ ...EMPTY_PLAN, ...current }));

  const inputs = [view, ...(same ? [] : [suggested.view])].map((own, index) =>
    dayInput(data, past, own, index === 0 ? draft : suggested.draft, {
      late: luck.late / 100,
      missing: luck.missing / 100,
    }),
  );
  const [advice, suggestedAdvice] = useDoorAdvice(
    missingRooms ? inputs : inputs.slice(0, 1),
    (detail.value !== null || missingRooms) && view.plan.rooms > 0,
  );
  const [ownInput] = inputs;
  const key = JSON.stringify([
    luck,
    ownInput?.seed,
    ownInput?.projects,
    ownInput?.queues.map(({ rooms, inside: _inside, ...queue }) => [
      queue,
      rooms.map((room) => room.doorPlaces),
    ]),
  ]);
  const done = days.state.status === "done" ? days.state : null;
  const current = done?.key === key ? done.plans : null;
  const worst = current?.[0]
    ? new Map(current[0].summary.queues.map((queue) => [queue.id, queue.worstFinish]))
    : null;

  const editing: PlanEditing = {
    rename: (id, name) => change((own) => rename(own, id, name)),
    isNameTaken: (id, name) => isNameTaken(draft, data, id, name),
    remove: (id) => {
      setSelection(null);
      change((own) => removeTrial(own, id));
    },
    editQueue: (id, field, value) => change((own) => editQueue(own, data, id, field, value)),
    setRooms: (queue, count) => setDraft(setRoomCount(draft, data, view, queue, count, roomName)),
    moveRoom: (id, queueId) => change((own) => moveRoom(own, data, id, queueId)),
    leaveRoom: (id) => change((own) => leaveRoom(own, data, id)),
    addTrialRoom: (queueId) =>
      change((own) => addTrialRoom(own, newRoomName(own, data, roomName), queueId)),
  };
  const addQueue = () => {
    const next = addTrialQueue(draft, {
      name: newQueueName(draft, data, (number) => t("judgingPlanQueueName", { number })),
      teams:
        view.queues.length === 0
          ? view.projects
          : Math.round(view.projects * (guess?.middleShare ?? 0)),
      ...data.defaults,
    });
    setDraft(next);
    const id = next.trialQueues.at(-1)?.id;
    if (id !== undefined) setSelection(id);
  };

  async function chooseSource(eventKey: string | null) {
    if (eventKey === null) {
      setDraft(EMPTY_PLAN);
      return;
    }
    try {
      setDraft(planFromPast(eventKey, await getPastJudging(eventKey), roomName));
    } catch (err) {
      showErrorToast(err, t("judgingPlanCouldNotLoad"));
    }
  }

  async function apply(trialRoomIds: ReadonlySet<number>) {
    setApplying(true);
    setApplyError(null);
    try {
      await applyJudgingPlan(changesToApply(data, draft, trialRoomIds));
      change((own) => withoutApplied(own, trialRoomIds));
      toast.success(t("judgingPlanApplied"), { compactTitle: t("judgingPlanApply") });
      setReviewing(false);
      await reload();
    } catch (err) {
      const reason = apiErrorReason(err);
      setApplyError(
        `${apiErrorText(err, t, t("judgingPlanCouldNotApply"))} ${t("judgingPlanNothingSaved")}`,
      );
      if (
        reason === ERROR_REASONS.JUDGING_PLAN_CHANGED ||
        reason === ERROR_REASONS.JUDGING_PLAN_ROOM_BUSY
      )
        await reload();
    } finally {
      setApplying(false);
    }
  }

  const queue = view.queues.find((own) => own.id === detail.value);
  const { teamsAtDoors } = view.plan;
  const canApply = draft.trialRooms.length > 0 || eventChanges(data, draft).length > 0;
  const addQueueButton = (
    <Button variant={view.queues.length === 0 ? "default" : "outline"} onClick={addQueue}>
      <PlusIcon aria-hidden="true" />
      {t("judgingPlanAddQueue")}
    </Button>
  );

  return (
    <>
      {actionHost &&
        canApply &&
        createPortal(
          <Button
            onClick={() => {
              setApplyError(null);
              setReviewing(true);
            }}
          >
            {t("judgingPlanApply")}
          </Button>,
          actionHost,
        )}
      {view.queues.length > 0 && (
        <div className="space-y-1">
          <PlanAnswer view={view} />
          {teamsAtDoors > 0 && (
            <p className="text-sm text-muted-foreground">
              {view.peoplePerTeam === null
                ? t("judgingPlanAtDoors", { count: teamsAtDoors })
                : t("judgingPlanPeopleAtDoors", {
                    count: teamsAtDoors,
                    people: Math.round(teamsAtDoors * view.peoplePerTeam),
                  })}
            </p>
          )}
          {missingRooms && (
            <div className="pt-2">
              <Button
                variant="outline"
                onClick={() =>
                  setDraft(
                    withDoorPlaces(
                      suggested.draft,
                      data,
                      suggested.view,
                      suggestedAdvice ?? advice,
                    ),
                  )
                }
              >
                {suggested.view.plan.rooms > view.plan.rooms
                  ? t("judgingPlanSuggest", { count: suggested.view.plan.rooms })
                  : t("judgingPlanShareRooms")}
              </Button>
            </div>
          )}
        </div>
      )}
      <PlanFields
        data={data}
        draft={draft}
        view={view}
        eventTime={(iso) => formatEventDate(iso, language, "dayMonthTime")}
        onDraft={(fields) => change((own) => ({ ...own, ...fields }))}
        onSource={(eventKey) => void chooseSource(eventKey)}
        onGuess={
          guess && !draft.source && hidesGuess(draft) ? () => change(backToGuess) : undefined
        }
        years={
          !data.started && (
            <PastYears years={pastYears.years} onAdd={pastYears.add} onRemove={pastYears.remove} />
          )
        }
      />
      {view.queues.length === 0 ? (
        <EmptyState
          art="list"
          title={t("judgingPlanEmpty")}
          description={t("judgingPlanEmptyHelp")}
          action={addQueueButton}
        />
      ) : (
        <>
          <div className="space-y-4">
            <PlanList
              view={view}
              worst={worst}
              typed={typed}
              teamsFixed={data.started}
              time={time}
              onOpen={setSelection}
              onTeams={(id, teams) => editing.editQueue(id, "teams", teams)}
              onRooms={editing.setRooms}
            />
            {view.spareRooms.length > 0 && (
              <p className="type-meta">
                {t("judgingPlanSpareRooms", {
                  rooms: view.spareRooms.map((room) => room.name).join(", "),
                })}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {addQueueButton}
              {hasPlan(draft) && (
                <Button variant="ghost" onClick={() => setResetting(true)}>
                  <ArrowCounterClockwiseIcon aria-hidden="true" />
                  {t("judgingPlanReset")}
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-2">
            <PlanSimulation
              days={days}
              plans={current}
              outdated={done !== null && current === null}
              suggestedRooms={suggested.view.plan.rooms}
              luck={luck}
              disabled={view.plan.finishesIn === null || view.plan.finishesIn === 0}
              time={time}
              onLuck={setLuck}
              onRun={() => days.run(key, inputs)}
            />
            <PlanTechnical
              view={view}
              simulated={current?.[0] ?? null}
              handoffMinutes={data.handoffMinutes}
              seed={draft.seed}
              time={time}
              onSeed={(seed) => change((own) => ({ ...own, seed }))}
            />
          </div>
        </>
      )}

      {queue && (
        <SidePanelEditor
          key={detail.key}
          open={detail.open}
          onOpenChange={(open) => {
            if (!open) setSelection(null);
          }}
          title={queue.name}
          icon={StackIcon}
          state={queue.trial ? <TrialMark /> : undefined}
          cancel={false}
        >
          <QueueDetail
            queue={queue}
            view={view}
            teamsFixed={data.started && !queue.trial}
            time={time}
            advice={advice?.get(queue.id)}
            editing={editing}
          />
        </SidePanelEditor>
      )}
      <PlanReview
        key={reviewing ? "open" : "closed"}
        open={reviewing}
        data={data}
        draft={draft}
        view={view}
        pending={applying}
        error={applyError}
        naming={editing}
        onDraft={setDraft}
        onClose={() => setReviewing(false)}
        onApply={(trialRoomIds) => void apply(trialRoomIds)}
      />
      <AlertModal
        open={resetting}
        onOpenChange={setResetting}
        title={t("judgingPlanResetQuestion")}
        description={t("judgingPlanResetHelp")}
        cancelLabel={t("cancel")}
        confirmLabel={t("judgingPlanReset")}
        onConfirm={() => {
          setDraft(EMPTY_PLAN);
          setResetting(false);
        }}
      />
    </>
  );
}
