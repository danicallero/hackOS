"use client";

// H46: a sponsor representative only manages their own enterprises' queues. Grouped by enterprise
// because sharing a queue is a decision about its challenges.

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/csr/ArrowsSplit";
import { ListPlusIcon } from "@phosphor-icons/react/dist/csr/ListPlus";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { MobileFacts, MobileLinkRow } from "@/components/common/mobile-row";
import { PageSection } from "@/components/common/page-section";
import { PartOfTotal } from "@/components/common/part-of-total";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { useConfiguredTimes } from "@/components/queue/queue-times";
import { Button } from "@/components/ui/button";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useLocale } from "@/lib/i18n";
import {
  clearQueue,
  generateQueue,
  getQueueDraw,
  listQueueGroups,
  type QueueDraw,
  type QueueGroup,
  type QueuePlan,
  splitQueueGroup,
} from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { QueueDrawResult } from "./queue-draw-result";
import { QueuePlacesHint } from "./queue-places-hint";
import { QueueAdvice, useQueuePlan } from "./queue-plan";
import { SharedQueueEditor } from "./shared-queue-editor";

interface EnterpriseQueues {
  enterpriseId: number;
  enterpriseName: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  queues: QueueGroup[];
  challenges: Array<{ id: number; title: string }>;
}

function byEnterprise(groups: QueueGroup[]): EnterpriseQueues[] {
  const map = new Map<number, EnterpriseQueues>();
  for (const queue of groups) {
    let entry = map.get(queue.enterpriseId);
    if (!entry) {
      entry = {
        enterpriseId: queue.enterpriseId,
        enterpriseName: queue.enterpriseName,
        logoUrl: queue.enterpriseLogoUrl,
        logoNegativeUrl: queue.enterpriseLogoNegativeUrl,
        queues: [],
        challenges: [],
      };
      map.set(queue.enterpriseId, entry);
    }
    entry.queues.push(queue);
    entry.challenges.push(...queue.challenges);
  }
  return [...map.values()];
}

const queueHref = (queue: QueueGroup) => `/queue/queues/${queue.id}`;
const challengeTitles = (queue: QueueGroup) =>
  queue.challenges.map((challenge) => challenge.title).join(", ");

function SharedQueueIcon() {
  const { t } = useLocale();
  return (
    <StackIcon
      className="text-muted-foreground size-4 shrink-0"
      aria-label={t("sharedQueueLabel")}
    />
  );
}

/** H40, H46: the figure of the judging desk, and before it the teams that will be in the queue. */
function EvaluatedTeams({ queue, planned = 0 }: { queue: QueueGroup; planned?: number }) {
  const { t } = useLocale();
  const { evaluatedTeams } = queue;
  const totalTeams = Math.max(queue.totalTeams, planned);
  return (
    <PartOfTotal
      part={evaluatedTeams}
      total={totalTeams}
      label={t("judgingEvaluatedOf", { done: evaluatedTeams, total: totalTeams })}
    />
  );
}

export function QueuesPanel({
  canAdmin,
  revision,
}: {
  canAdmin: boolean;
  /** Changes when the queues were generated from outside the panel. */
  revision: number;
}) {
  const { t } = useLocale();
  const [groups, setGroups] = useState<QueueGroup[] | null>(null);
  const [draw, setDraw] = useState<QueueDraw | null>(null);
  const [plan, setPlan] = useState<QueuePlan | null>(null);
  useScrollRestoration("queue-queues-list:scroll", groups !== null);

  const load = useCallback(async () => {
    const [queues, lastDraw] = await Promise.allSettled([
      listQueueGroups(),
      canAdmin ? getQueueDraw() : null,
    ]);
    if (queues.status === "rejected")
      showErrorToast(queues.reason, t("couldNotLoadQueues"), {
        compactTitle: t("queueTeamQueues"),
      });
    if (lastDraw.status === "rejected")
      showErrorToast(lastDraw.reason, t("queueDrawLoadFailed"), {
        compactTitle: t("queueDrawTitle"),
      });
    setGroups((shown) => (queues.status === "fulfilled" ? queues.value : (shown ?? [])));
    if (lastDraw.status === "fulfilled") {
      setDraw(lastDraw.value?.canRedraw ? lastDraw.value.draw : null);
      setPlan(lastDraw.value?.plan ?? null);
    }
  }, [canAdmin, t]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means new queues.
  useEffect(() => {
    void load();
  }, [load, revision]);

  useLiveReload(
    REALTIME_SCOPES.QUEUE,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
    load,
  );

  const enterprises = useMemo(() => byEnterprise(groups ?? []), [groups]);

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
      {canAdmin && <QueuePlacesHint judged={groups.some((queue) => queue.evaluationStarted)} />}
      {draw && <QueueDrawResult draw={draw} onChanged={load} />}
      {enterprises.map((enterprise) => (
        <EnterpriseQueuesCard
          key={enterprise.enterpriseId}
          enterprise={enterprise}
          plan={plan}
          onChanged={load}
        />
      ))}
    </div>
  );
}

function EnterpriseQueuesCard({
  enterprise,
  plan,
  onChanged,
}: {
  enterprise: EnterpriseQueues;
  plan: QueuePlan | null;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [creating, setCreating] = useState(false);
  const { open: editorOpen, value: editorShown, key: editorKey } = useOverlayPresence(creating);
  const [busy, setBusy] = useState(false);
  const [splitQueueId, setSplitQueueId] = useState<number | null>(null);
  const [clearQueueId, setClearQueueId] = useState<number | null>(null);
  const [queueActionBusyId, setQueueActionBusyId] = useState<number | null>(null);

  const configured = useConfiguredTimes();
  const planned = useQueuePlan(plan);

  const { enterpriseId } = enterprise;
  const availableChallenges = enterprise.queues
    .filter((queue) => !queue.shared && !queue.evaluationStarted)
    .flatMap((queue) => queue.challenges);
  const canAddSharedQueue = availableChallenges.length > 1;

  const queueName = (id: number | null) =>
    enterprise.queues.find((queue) => queue.id === id)?.displayName ?? "";

  const guard = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await onChanged();
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueue"), { compactTitle: t("toastSaveQueue") });
    } finally {
      setBusy(false);
    }
  };

  const generateOneQueue = async (queueId: number) => {
    setQueueActionBusyId(queueId);
    try {
      const result = await generateQueue(queueId);
      await onChanged();
      toast.success(t("queueGenerated", { count: result.inserted + result.revived }), {
        compactTitle: t("generateQueues"),
      });
    } catch (err) {
      showErrorToast(err, t("couldNotGenerateQueues"), { compactTitle: t("generateQueues") });
    } finally {
      setQueueActionBusyId(null);
    }
  };

  const clearOneQueue = async () => {
    if (clearQueueId === null) return;
    const queueId = clearQueueId;
    setQueueActionBusyId(queueId);
    try {
      await clearQueue(queueId);
      setClearQueueId(null);
      await onChanged();
      toast.success(t("queueCleared"), { compactTitle: t("clearQueue") });
    } catch (err) {
      showErrorToast(err, t("couldNotClearQueue"), { compactTitle: t("clearQueue") });
    } finally {
      setQueueActionBusyId(null);
    }
  };

  const actionsBlocked = busy || queueActionBusyId !== null;
  const rowActions = (queue: QueueGroup): RowAction[] => [
    {
      id: "generate",
      label: t("generateQueue"),
      icon: <ListPlusIcon aria-hidden="true" />,
      disabled: actionsBlocked,
      onSelect: () => void generateOneQueue(queue.id),
    },
    ...(queue.shared && !queue.evaluationStarted
      ? [
          {
            id: "split",
            label: t("splitSharedQueue"),
            icon: <ArrowsSplitIcon aria-hidden="true" />,
            disabled: actionsBlocked,
            onSelect: () => setSplitQueueId(queue.id),
          },
        ]
      : []),
    ...(queue.evaluationStarted
      ? []
      : [
          {
            id: "clear",
            label: t("clearQueue"),
            icon: <TrashIcon aria-hidden="true" />,
            destructive: true,
            disabled: actionsBlocked,
            onSelect: () => setClearQueueId(queue.id),
          },
        ]),
  ];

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
            <QueueAdvice advice={planned?.advice(queue.id) ?? null} />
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
      cell: (queue) => <EvaluatedTeams queue={queue} planned={planned?.teams(queue.id)} />,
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
    ...(planned
      ? [
          {
            id: "end",
            header: planned.label,
            width: "w-40",
            align: "right",
            // Wrapped, so a company without rooms keeps the column and its table lines up.
            cell: (queue) => <span>{planned.end(queue.id)}</span>,
          } satisfies Column<QueueGroup>,
        ]
      : []),
  ];

  return (
    <PageSection
      prominent
      title={enterprise.enterpriseName}
      action={
        canAddSharedQueue ? (
          <Button
            variant="outline"
            onClick={() => setCreating(true)}
            disabled={busy || queueActionBusyId !== null}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("addSharedQueue")}
          </Button>
        ) : undefined
      }
    >
      <DataTable
        label={enterprise.enterpriseName}
        columns={columns}
        data={enterprise.queues}
        getRowId={(queue) => String(queue.id)}
        getRowHref={queueHref}
        rowName={(queue) => queue.displayName}
        rowActions={rowActions}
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
                actions={rowActions(queue)}
              />
            }
          >
            {queue.shared && <span>{challengeTitles(queue)}</span>}
            <QueueAdvice advice={planned?.advice(queue.id) ?? null} />
            <MobileFacts
              items={[
                { id: "rooms", label: t("rooms"), value: queue.rooms.length },
                {
                  id: "teams",
                  label: t("queueTeams"),
                  value: <EvaluatedTeams queue={queue} planned={planned?.teams(queue.id)} />,
                },
                ...(planned?.end(queue.id)
                  ? [{ id: "end", label: planned.label, value: planned.end(queue.id) }]
                  : []),
              ]}
            />
            <MobileFacts items={configured(queue)} />
          </MobileLinkRow>
        )}
      />

      {editorShown && (
        <SharedQueueEditor
          key={editorKey}
          open={editorOpen}
          enterprise={{ id: enterpriseId, name: enterprise.enterpriseName }}
          challenges={availableChallenges}
          onClose={() => setCreating(false)}
          onCreated={onChanged}
        />
      )}

      <AlertModal
        open={splitQueueId !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setSplitQueueId(null);
        }}
        title={t("splitSharedQueueTitle", { name: queueName(splitQueueId) })}
        description={t("splitSharedQueueDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("splitSharedQueue")}
        destructive
        pending={busy}
        onConfirm={() =>
          void guard(async () => {
            if (splitQueueId === null) return;
            await splitQueueGroup(enterpriseId, splitQueueId);
            setSplitQueueId(null);
          })
        }
      />

      <AlertModal
        open={clearQueueId !== null}
        onOpenChange={(open) => {
          if (!open && queueActionBusyId === null) setClearQueueId(null);
        }}
        title={t("clearQueueTitle", { name: queueName(clearQueueId) })}
        description={t("clearQueueDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("clearQueue")}
        destructive
        pending={queueActionBusyId === clearQueueId}
        onConfirm={() => void clearOneQueue()}
      />
    </PageSection>
  );
}
