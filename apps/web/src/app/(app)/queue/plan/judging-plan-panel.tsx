"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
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
import { applyJudgingPlan, getJudgingPlanner } from "@/lib/queue";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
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
  reload,
  actionHost,
}: {
  data: JudgingPlannerData;
  reload: () => Promise<void>;
  actionHost: HTMLElement | null;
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

  const queue = view.queues.find((own) => own.id === detail.value);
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
        <div className="space-y-3">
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
      <PlanFields
        data={data}
        draft={draft}
        view={view}
        eventTime={(iso) => formatEventDate(iso, language, "dayMonthTime")}
        onDraft={(fields) => setDraft((own) => ({ ...own, ...fields }))}
      />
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
          <PlanList
            view={view}
            late={late}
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
        confirmLabel={t("judgingPlanReset")}
        onConfirm={() => {
          setDraft(EMPTY_PLAN);
          setResetting(false);
        }}
      />
    </>
  );
}
