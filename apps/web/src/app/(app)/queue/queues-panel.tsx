"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveRoom } from "@hackos/shared/localized-text";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import type { RowAction } from "@/components/common/row-actions";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Progress } from "@/components/ui/progress";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useLocale } from "@/lib/i18n";
import { listQueueGroups, type QueueGroup } from "@/lib/queue";
import { showErrorToast } from "@/lib/toast";
import { QueuesTable } from "./queues-table";
import { type QueueActions, useQueueActions } from "./use-queue-actions";

/** What is done to a queue of the event, from its menu. */
export function useQueueMenu(actions: QueueActions) {
  const { t } = useLocale();
  return (group: QueueGroup): RowAction[] => [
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
}

/** H40: how much of the judging is done, over every queue. */
export function JudgingProgress({ groups }: { groups: QueueGroup[] }) {
  const { t } = useLocale();
  const sum = (of: (queue: QueueGroup) => number) =>
    groups.reduce((total, queue) => total + of(queue), 0);
  const done = sum((queue) => queue.evaluatedTeams);
  const total = sum((queue) => queue.totalTeams);
  if (total === 0) return null;
  const label = t("judgingEvaluatedOf", { done, total });
  return (
    <div className="max-w-md space-y-3 pb-1" data-judging-progress="">
      <p className="type-figure">{label}</p>
      <Progress value={done} max={total} aria-label={label} />
    </div>
  );
}

/** H46: the queues for whoever does not run the judging. A company only sees its own. */
export function QueuesPanel() {
  const { t, language } = useLocale();
  const [groups, setGroups] = useState<QueueGroup[] | null>(null);
  useScrollRestoration("queue-queues-list:scroll", groups !== null);

  const load = useCallback(async () => {
    try {
      setGroups(await listQueueGroups());
    } catch (err) {
      showErrorToast(err, t("couldNotLoadQueues"), { compactTitle: t("queueTeamQueues") });
      setGroups((shown) => shown ?? []);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useLiveReload(
    REALTIME_SCOPES.QUEUE,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
    load,
  );

  const actions = useQueueActions(groups ?? [], load);
  const menu = useQueueMenu(actions);

  if (groups === null)
    return (
      <SkeletonRegion>
        <SkeletonRows rows={6} meta />
      </SkeletonRegion>
    );
  if (groups.length === 0) return <EmptyState art="list" title={t("noQueuesYet")} />;

  return (
    <>
      {groups.some((group) => group.evaluationStarted) && <JudgingProgress groups={groups} />}
      <QueuesTable
        rows={groups.map((group) => ({
          id: group.id,
          name: group.displayName,
          group,
          rooms: group.rooms.length,
          roomNames: group.rooms.map((room) => resolveRoom(room, language).name).join(", "),
        }))}
        actionsFor={menu}
      />
      {actions.dialogs}
    </>
  );
}
