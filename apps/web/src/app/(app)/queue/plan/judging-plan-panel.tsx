"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { JudgingPlannerData, PastEditionShape } from "@hackos/shared/judging-plan";
import { resolveRoom } from "@hackos/shared/localized-text";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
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
import { PlanDetail, type PlanEditing, QueueDetail, RoomDetail } from "./plan-detail";
import { PlanFields } from "./plan-fields";
import {
  addTrialQueue,
  addTrialRoom,
  changesToApply,
  dayInput,
  EMPTY_PLAN,
  editQueue,
  hasPlan,
  moveRoom,
  type PlanDraft,
  type PlanView,
  planFromPast,
  planView,
  removeTrial,
  rename,
  suggestRooms,
  withoutApplied,
} from "./plan-model";
import { PlanQueues } from "./plan-queues";
import { PlanReview } from "./plan-review";
import { type Luck, PlanSimulation } from "./plan-simulation";
import { PlanTechnical } from "./plan-technical";
import { planAnswer, usePlanTime } from "./plan-text";
import { type PlanSelection, PlanTimeline } from "./plan-timeline";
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
  const [selection, setSelection] = useState<PlanSelection | null>(null);
  const detail = useOverlayPresence(selection);
  const [reviewing, setReviewing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [luck, setLuck] = useState<Luck>({ late: 20, missing: 0 });
  const days = useSimulatedDays();

  const roomName = useCallback((number: number) => t("judgingPlanRoomName", { number }), [t]);
  const viewOf = useCallback(
    (own: PlanDraft) => planView(data, past, own, (room) => resolveRoom(room, language).name),
    [data, past, language],
  );
  const view = useMemo(() => viewOf(draft), [viewOf, draft]);
  const suggested = useMemo(() => {
    const own = suggestRooms(draft, data, view, roomName);
    return { draft: own, view: viewOf(own) };
  }, [draft, data, view, roomName, viewOf]);
  const time = usePlanTime(view.origin);
  const same = roomsKey(view) === roomsKey(suggested.view);
  const change = (next: (current: PlanDraft) => PlanDraft) =>
    setDraft((current) => next({ ...EMPTY_PLAN, ...current }));

  const inputs = [view, ...(same ? [] : [suggested.view])].map((own, index) =>
    dayInput(data, past, own, index === 0 ? draft : suggested.draft, {
      late: luck.late / 100,
      missing: luck.missing / 100,
    }),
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
  const spread = current?.[0]
    ? new Map(current[0].summary.queues.map((queue) => [queue.id, queue]))
    : null;

  const editing: PlanEditing = {
    rename: (id, name) => change((own) => rename(own, id, name)),
    remove: (id) => {
      setSelection(null);
      change((own) => removeTrial(own, id));
    },
    editQueue: (id, field, value) => change((own) => editQueue(own, data, id, field, value)),
    moveRoom: (id, queueId) => change((own) => moveRoom(own, data, id, queueId)),
    addRoom: (queueId) =>
      change((own) =>
        addTrialRoom(own, roomName(data.rooms.length + own.trialRooms.length + 1), queueId),
      ),
  };
  const addQueue = () => {
    const next = addTrialQueue(draft, {
      name: t("judgingPlanQueueName", { number: draft.trialQueues.length + 1 }),
      teams: view.queues.length === 0 ? view.projects : 0,
      ...data.defaults,
    });
    setDraft(next);
    const id = next.trialQueues.at(-1)?.id;
    if (id !== undefined) setSelection({ kind: "queue", id });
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

  const chosen = detail.value;
  const allRooms = [...view.queues.flatMap((queue) => queue.rooms), ...view.spareRooms];
  const queue = chosen?.kind === "queue" ? view.queues.find((own) => own.id === chosen.id) : null;
  const room = chosen?.kind === "room" ? allRooms.find((own) => own.id === chosen.id) : null;
  const { teamsAtDoors } = view.plan;
  const nothingYet = view.queues.length === 0;

  return (
    <>
      {actionHost &&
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
      <PlanFields
        data={data}
        draft={draft}
        view={view}
        eventTime={(iso) => formatEventDate(iso, language, "dayMonthTime")}
        onDraft={(fields) => change((own) => ({ ...own, ...fields }))}
        onSource={(eventKey) => void chooseSource(eventKey)}
      />
      {nothingYet ? (
        <EmptyState
          art="list"
          title={t("judgingPlanEmpty")}
          description={t("judgingPlanEmptyHelp")}
          action={
            <Button onClick={addQueue}>
              <PlusIcon aria-hidden="true" />
              {t("judgingPlanAddQueue")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="space-y-1">
            <PlanAnswer view={view} />
            {teamsAtDoors > 0 && (
              <p className="text-sm text-muted-foreground">
                {data.peoplePerTeam === null
                  ? t("judgingPlanAtDoors", { count: teamsAtDoors })
                  : t("judgingPlanPeopleAtDoors", {
                      count: teamsAtDoors,
                      people: Math.round(teamsAtDoors * data.peoplePerTeam),
                    })}
              </p>
            )}
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={same} onClick={() => setDraft(suggested.draft)}>
                {t("judgingPlanSuggest")}
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  change((own) =>
                    addTrialRoom(
                      own,
                      roomName(data.rooms.length + own.trialRooms.length + 1),
                      null,
                    ),
                  )
                }
              >
                <PlusIcon aria-hidden="true" />
                {t("judgingPlanAddRoom")}
              </Button>
              {hasPlan(draft) && (
                <Button variant="ghost" onClick={() => setResetting(true)}>
                  <ArrowCounterClockwiseIcon aria-hidden="true" />
                  {t("judgingPlanReset")}
                </Button>
              )}
            </div>
            <PlanTimeline
              view={view}
              spread={spread}
              selection={selection}
              onSelect={setSelection}
              onMove={editing.moveRoom}
            />
          </div>
          <PageSection title={t("judgingPlanQueues")}>
            <PlanQueues
              view={view}
              time={time}
              onOpen={(id) => setSelection({ kind: "queue", id })}
              onAdd={addQueue}
              onRemove={editing.remove}
            />
          </PageSection>
          <PlanSimulation
            days={days}
            outdated={done !== null && current === null}
            luck={luck}
            disabled={view.plan.finishesIn === null || view.plan.finishesIn === 0}
            time={time}
            onLuck={setLuck}
            onRun={() => days.run(key, inputs)}
            rows={(current ?? []).map((plan, index) => ({
              id: index === 0 ? "plan" : "suggested",
              name: t(index === 0 ? "judgingPlanThisPlan" : "judgingPlanSuggested"),
              rooms: index === 0 ? view.plan.rooms : suggested.view.plan.rooms,
              plan,
            }))}
          />
          <PlanTechnical
            view={view}
            simulated={current?.[0] ?? null}
            handoffMinutes={data.handoffMinutes}
            seed={draft.seed}
            time={time}
            onSeed={(seed) => change((own) => ({ ...own, seed }))}
          />
        </>
      )}

      {(queue || room) && (
        <PlanDetail
          key={detail.key}
          open={detail.open}
          title={(queue ?? room)?.name ?? ""}
          kind={queue ? "queue" : "room"}
          trial={Boolean((queue ?? room)?.trial)}
          onClose={() => setSelection(null)}
        >
          {queue && (
            <QueueDetail
              queue={queue}
              planned={view.plan.queues.get(queue.id)}
              rooms={allRooms.filter((own) => own.queueId !== queue.id && !own.busy)}
              teamsFixed={data.started && !queue.trial}
              time={time}
              editing={editing}
            />
          )}
          {room && <RoomDetail room={room} queues={view.queues} editing={editing} />}
        </PlanDetail>
      )}
      <PlanReview
        key={reviewing ? "open" : "closed"}
        open={reviewing}
        data={data}
        draft={draft}
        view={view}
        pending={applying}
        error={applyError}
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
