"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { resolveRoom } from "@hackos/shared/localized-text";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import type { RowAction } from "@/components/common/row-actions";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useLiveReload } from "@/hooks/use-live-reload";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import {
  applyJudgingPlan,
  getJudgingPlanner,
  getQueueDraw,
  listQueueGroups,
  type QueueDraw,
  type QueueGroup,
} from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { QueueDrawResult } from "../queue-draw-result";
import { QueuePlacesHint } from "../queue-places-hint";
import { QueuesPanel } from "../queues-panel";
import { useQueueActions } from "../use-queue-actions";
import { type PlanEditing, QueueDetail } from "./plan-detail";
import { PlanFields } from "./plan-fields";
import { PlanList } from "./plan-list";
import {
  addTrialQueue,
  addTrialRoom,
  changesToApply,
  dayInput,
  EMPTY_PLAN,
  editQueue,
  eventChanges,
  expectedProjects,
  hasPlan,
  isNameTaken,
  lacksRooms,
  leaveRoom,
  markPopular,
  moveRoom,
  newQueueName,
  newRoomName,
  type PlanDraft,
  type PlanView,
  planView,
  removeTrial,
  rename,
  setRoomCount,
  suggestRooms,
  withDoorPlaces,
  withoutApplied,
} from "./plan-model";
import { PlanReview } from "./plan-review";
import { planAnswer, usePlanTime } from "./plan-text";
import { TrialMark } from "./trial-mark";
import { type PlanOutlook, useOutlook } from "./use-outlook";

/**
 * H29, H39, H46: the queues of the event for whoever runs the judging. A change starts a plan, which
 * stays in the browser until it is applied.
 */

const EVENTS_THAT_CHANGE_IT = [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED];

interface EventQueues {
  data: JudgingPlannerData;
  groups: QueueGroup[];
  draw: QueueDraw | null;
}

export function QueuesWorkspace({
  revision,
  onPlanning,
}: {
  /** Changes when the queues were generated from outside. */
  revision: number;
  onPlanning: (planning: boolean) => void;
}) {
  const { t } = useLocale();
  const [event, setEvent] = useState<EventQueues | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(async () => {
    const [planner, groups, draw] = await Promise.allSettled([
      getJudgingPlanner(),
      listQueueGroups(),
      getQueueDraw(),
    ]);
    if (groups.status === "rejected")
      showErrorToast(groups.reason, t("couldNotLoadQueues"), {
        compactTitle: t("queueTeamQueues"),
      });
    if (draw.status === "rejected")
      showErrorToast(draw.reason, t("queueDrawLoadFailed"), { compactTitle: t("queueDrawTitle") });
    setError(planner.status === "rejected" ? planner.reason : null);
    setEvent((shown) => {
      const data = planner.status === "fulfilled" ? planner.value : shown?.data;
      if (!data) return null;
      const last = draw.status === "fulfilled" ? draw.value : null;
      return {
        data,
        groups: groups.status === "fulfilled" ? groups.value : (shown?.groups ?? []),
        draw: last ? (last.canRedraw ? last.draw : null) : (shown?.draw ?? null),
      };
    });
  }, [t]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means new queues.
  useEffect(() => {
    void load();
  }, [load, revision]);
  useLiveReload(REALTIME_SCOPES.QUEUE, EVENTS_THAT_CHANGE_IT, load);
  useScrollRestoration("queue-queues-list:scroll", event !== null);

  // A failed reload keeps the queues on screen; the next event tries again.
  if (event)
    return <Workspace key={event.data.eventKey} {...event} reload={load} onPlanning={onPlanning} />;
  // Without its times the judging still has to go on.
  if (error)
    return (
      <>
        <LoadFailure title={t("judgingPlanCouldNotLoad")} error={error} onRetry={load} />
        <QueuesPanel />
      </>
    );
  return (
    <SkeletonRegion>
      <SkeletonRows rows={8} meta />
    </SkeletonRegion>
  );
}

/** How much of the judging is done, over every queue. */
function JudgingProgress({ groups }: { groups: QueueGroup[] }) {
  const { t } = useLocale();
  const sum = (of: (queue: QueueGroup) => number) =>
    groups.reduce((total, queue) => total + of(queue), 0);
  const done = sum((queue) => queue.evaluatedTeams);
  const total = sum((queue) => queue.totalTeams);
  if (total === 0) return null;
  const label = t("judgingEvaluatedOf", { done, total });
  return (
    <div className="max-w-md space-y-2" data-judging-progress="">
      <p className="text-sm tabular-nums">{label}</p>
      <Progress value={done} max={total} aria-label={label} />
    </div>
  );
}

function PlanAnswer({ view, outlook }: { view: PlanView; outlook: PlanOutlook }) {
  const { t } = useLocale();
  const time = usePlanTime(view.origin);
  const { tone, text } = planAnswer(view, outlook, t, time);
  return (
    <p role="status" data-plan-answer={outlook.status} className="type-section-title text-balance">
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
  groups,
  draw,
  reload,
  onPlanning,
}: EventQueues & {
  reload: () => Promise<void>;
  onPlanning: (planning: boolean) => void;
}) {
  const { t, language } = useLocale();
  const [draft, setDraft] = usePersistedState<PlanDraft>(
    `judging-plan:${data.eventKey}`,
    EMPTY_PLAN,
    { storage: "local" },
  );
  const [selection, setSelection] = useState<number | null>(null);
  const detail = useOverlayPresence(selection);
  const [reviewing, setReviewing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const roomName = useCallback((number: number) => t("judgingPlanRoomName", { number }), [t]);
  const viewOf = useCallback(
    (own: PlanDraft) => planView(data, own, (room) => resolveRoom(room, language).name),
    [data, language],
  );
  const view = useMemo(() => viewOf(draft), [viewOf, draft]);
  const suggested = useMemo(() => {
    const own = suggestRooms(draft, data, view, roomName);
    return { draft: own, view: viewOf(own) };
  }, [draft, data, view, roomName, viewOf]);
  const inputs = useMemo(
    () => [view, suggested.view].map((own) => dayInput(data, own)),
    [data, view, suggested],
  );
  const outlook = useOutlook(inputs);
  const [now, better] = outlook.plans.map(
    (plan) => new Map(plan.queues.map((queue) => [queue.id, queue])),
  );
  const time = usePlanTime(view.origin);
  const { length } = view;
  const late = new Set(
    view.queues.flatMap(({ id }) =>
      length !== null && (now?.get(id)?.badEnd ?? 0) > length ? id : [],
    ),
  );
  // Offered only to a plan that ends late for lack of rooms: one with rooms to spare is a choice.
  const missingRooms =
    lacksRooms(view) &&
    (view.plan.finishesIn === null ||
      (length !== null && (outlook.plans[0]?.badEnd ?? 0) > length));

  const editing: PlanEditing = {
    rename: (id, name) => setDraft((own) => rename(own, id, name)),
    isNameTaken: (id, name) => isNameTaken(draft, data, id, name),
    remove: (id) => {
      setSelection(null);
      setDraft((own) => removeTrial(own, id));
    },
    editQueue: (id, field, value) => setDraft((own) => editQueue(own, data, id, field, value)),
    setRooms: (queue, count) => setDraft(setRoomCount(draft, data, view, queue, count, roomName)),
    moveRoom: (id, queueId) => setDraft((own) => moveRoom(own, data, id, queueId)),
    leaveRoom: (id) => setDraft((own) => leaveRoom(own, data, id)),
    addTrialRoom: (queueId) =>
      setDraft((own) => addTrialRoom(own, newRoomName(own, data, roomName), queueId)),
    markPopular: (id, popular) => setDraft((own) => markPopular(own, id, popular)),
  };
  const addQueue = () => {
    const next = addTrialQueue(draft, {
      name: newQueueName(draft, data, (number) => t("judgingPlanQueueName", { number })),
      teams: null,
      ...data.defaults,
    });
    setDraft(next);
    const id = next.trialQueues.at(-1)?.id;
    if (id !== undefined) setSelection(id);
  };

  async function apply(trialRoomIds: ReadonlySet<number>) {
    setApplying(true);
    setApplyError(null);
    try {
      await applyJudgingPlan(changesToApply(data, draft, trialRoomIds));
      setDraft((own) => withoutApplied(own, trialRoomIds));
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

  const planning = hasPlan(draft, data);
  useEffect(() => {
    onPlanning(planning);
    return () => onPlanning(false);
  }, [planning, onPlanning]);

  const actions = useQueueActions(groups, reload);
  const byId = useMemo(() => new Map(groups.map((group) => [group.id, group])), [groups]);
  const actionsFor = (group: QueueGroup): RowAction[] => [
    ...(actions.canShare(group.enterpriseId)
      ? [
          {
            id: "share",
            label: t("addSharedQueue"),
            icon: <StackIcon aria-hidden="true" />,
            disabled: actions.busy,
            onSelect: () => actions.share(group),
          },
        ]
      : []),
    ...actions.actionsFor(group),
  ];

  const expected = expectedProjects(data);
  const queue = view.queues.find((own) => own.id === detail.value);
  const canApply = draft.trialRooms.length > 0 || eventChanges(data, draft).length > 0;
  const addQueueButton = (
    <Button variant={view.queues.length === 0 ? "default" : "outline"} onClick={addQueue}>
      <PlusIcon aria-hidden="true" />
      {t("judgingPlanAddQueue")}
    </Button>
  );

  const fields = (
    <PlanFields
      data={data}
      draft={draft}
      view={view}
      eventTime={(iso) => formatEventDate(iso, language, "dayMonthTime")}
      onDraft={(fields) => setDraft((own) => ({ ...own, ...fields }))}
    />
  );

  return (
    <>
      {view.queues.length > 0 && (
        <div className="space-y-3">
          {data.started && <JudgingProgress groups={groups} />}
          <PlanAnswer view={view} outlook={outlook} />
          {missingRooms && (
            <Button
              variant="outline"
              onClick={() =>
                setDraft(withDoorPlaces(suggested.draft, data, suggested.view, better))
              }
            >
              {suggested.view.plan.rooms > view.plan.rooms
                ? t("judgingPlanSuggest", { count: suggested.view.plan.rooms })
                : t("judgingPlanShareRooms")}
            </Button>
          )}
        </div>
      )}
      {!data.started && fields}
      {view.queues.length === 0 ? (
        <EmptyState
          art="list"
          title={t("judgingPlanEmpty")}
          description={t("judgingPlanEmptyHelp")}
          action={addQueueButton}
        />
      ) : (
        <div className="space-y-4">
          {view.simulated && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-plan-spread="">
              <p className="text-sm">
                {data.past
                  ? t("judgingPlanSpreadLike", { edition: data.past.edition })
                  : t("judgingPlanSpread")}
              </p>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setDraft((own) => ({ ...own, seed: own.seed + 1 }))}
              >
                {t("judgingPlanSpreadAgain")}
              </Button>
            </div>
          )}
          {!view.simulated && draft.projects === null && expected !== null && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => setDraft((own) => ({ ...own, projects: expected }))}
            >
              {t("judgingPlanSimulate", { count: expected })}
            </Button>
          )}
          <PlanList
            view={view}
            late={late}
            teamsFixed={data.started}
            time={time}
            groups={byId}
            actionsFor={actionsFor}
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
          {addQueueButton}
        </div>
      )}
      {data.started && fields}
      <QueuePlacesHint judged={groups.some((group) => group.evaluationStarted)} />
      {draw && <QueueDrawResult draw={draw} onChanged={reload} />}
      {actions.dialogs}
      <ContextualSaveBar
        dirty={planning}
        pending={false}
        label={t("judgingPlanTrying")}
        saveLabel={t("judgingPlanApply")}
        onSave={
          canApply
            ? () => {
                setApplyError(null);
                setReviewing(true);
              }
            : undefined
        }
        onDiscard={() => setResetting(true)}
      />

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
            places={now?.get(queue.id)?.places}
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
        confirmLabel={t("discardAction")}
        onConfirm={() => {
          setDraft(EMPTY_PLAN);
          setResetting(false);
        }}
      />
    </>
  );
}
