"use client";

// H46: a sponsor representative only manages their own enterprises' queues. Grouped by enterprise
// because sharing a queue is a decision about its challenges.

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { MobileFacts, MobileLinkRow } from "@/components/common/mobile-row";
import { PageSection } from "@/components/common/page-section";
import { PartOfTotal } from "@/components/common/part-of-total";
import { RowActions } from "@/components/common/row-actions";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { useConfiguredTimes } from "@/components/queue/queue-times";
import { Button } from "@/components/ui/button";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useLocale } from "@/lib/i18n";
import { listQueueGroups, type QueueGroup } from "@/lib/queue";
import { showErrorToast } from "@/lib/toast";
import { type QueueActions, useQueueActions } from "./use-queue-actions";

function byEnterprise(groups: QueueGroup[]): QueueGroup[][] {
  const map = new Map<number, QueueGroup[]>();
  for (const queue of groups)
    map.set(queue.enterpriseId, [...(map.get(queue.enterpriseId) ?? []), queue]);
  return [...map.values()];
}

export const queueHref = (queue: QueueGroup) => `/queue/queues/${queue.id}`;
export const challengeTitles = (queue: QueueGroup) =>
  queue.challenges.map((challenge) => challenge.title).join(", ");

export function SharedQueueIcon() {
  const { t } = useLocale();
  return (
    <StackIcon
      className="text-muted-foreground size-4 shrink-0"
      aria-label={t("sharedQueueLabel")}
    />
  );
}

/** H40, H46: the figure of the judging desk. */
export function EvaluatedTeams({ queue }: { queue: QueueGroup }) {
  const { t } = useLocale();
  const { evaluatedTeams, totalTeams } = queue;
  return (
    <PartOfTotal
      part={evaluatedTeams}
      total={totalTeams}
      label={t("judgingEvaluatedOf", { done: evaluatedTeams, total: totalTeams })}
    />
  );
}

/** H46: the queues of whoever does not run the judging, by company. */
export function QueuesPanel() {
  const { t } = useLocale();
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

  const enterprises = useMemo(() => byEnterprise(groups ?? []), [groups]);
  const actions = useQueueActions(groups ?? [], load);

  if (groups === null) {
    return (
      <SkeletonRegion>
        <SkeletonSection>
          <SkeletonRows rows={3} meta />
        </SkeletonSection>
      </SkeletonRegion>
    );
  }

  if (groups.length === 0) {
    return <EmptyState art="list" title={t("noQueuesYet")} />;
  }

  return (
    <div className="space-y-(--page-section-gap)">
      {enterprises.map((queues) => (
        <EnterpriseQueuesCard key={queues[0]?.enterpriseId} queues={queues} actions={actions} />
      ))}
      {actions.dialogs}
    </div>
  );
}

function EnterpriseQueuesCard({
  queues,
  actions,
}: {
  queues: QueueGroup[];
  actions: QueueActions;
}) {
  const { t } = useLocale();
  const configured = useConfiguredTimes();
  const [first] = queues;
  if (!first) return null;
  const { enterpriseId, enterpriseName } = first;

  // Fixed widths: the columns of every company's table line up.
  const columns: Column<QueueGroup>[] = [
    {
      id: "queue",
      header: t("columnQueue"),
      cell: (queue) => (
        <span className="flex min-w-0 items-center gap-2">
          {queue.shared && <SharedQueueIcon />}
          <span className="min-w-0 flex-1">
            <span className="block truncate type-row-title">{queue.displayName}</span>
            {queue.shared && <span {...ROW_META}>{challengeTitles(queue)}</span>}
          </span>
        </span>
      ),
    },
    {
      id: "rooms",
      header: t("rooms"),
      width: "w-20",
      align: "right",
      cell: (queue) => queue.rooms.length,
    },
    {
      id: "teams",
      header: t("queueTeams"),
      width: "w-24",
      align: "right",
      cell: (queue) => <EvaluatedTeams queue={queue} />,
    },
    ...(["presentation", "preparation"] as const).map(
      (time): Column<QueueGroup> => ({
        id: time,
        header: t(`${time}Time`),
        width: "w-48",
        align: "right",
        cell: (queue) => configured(queue).find(({ id }) => id === time)?.value,
      }),
    ),
  ];

  return (
    <PageSection
      prominent
      title={enterpriseName}
      action={
        actions.canShare(enterpriseId) ? (
          <Button variant="outline" onClick={() => actions.share(first)} disabled={actions.busy}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("addSharedQueue")}
          </Button>
        ) : undefined
      }
    >
      <DataTable
        label={enterpriseName}
        columns={columns}
        data={queues}
        getRowId={(queue) => String(queue.id)}
        getRowHref={queueHref}
        rowName={(queue) => queue.displayName}
        rowActions={actions.actionsFor}
        empty={{ title: t("noQueuesYet"), art: "list" }}
        renderMobileRow={(queue) => (
          <MobileLinkRow
            href={queueHref(queue)}
            title={queue.displayName}
            leading={queue.shared && <SharedQueueIcon />}
            control={
              <RowActions
                menuOnly
                menuLabel={t("rowActionsAria", { name: queue.displayName })}
                actions={actions.actionsFor(queue)}
              />
            }
          >
            {queue.shared && <span>{challengeTitles(queue)}</span>}
            <MobileFacts
              items={[
                { id: "rooms", label: t("rooms"), value: queue.rooms.length },
                { id: "teams", label: t("queueTeams"), value: <EvaluatedTeams queue={queue} /> },
              ]}
            />
            <MobileFacts items={configured(queue)} />
          </MobileLinkRow>
        )}
      />
    </PageSection>
  );
}
