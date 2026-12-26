"use client";

// H46: a sponsor representative only manages their own enterprises' queues. Grouped by enterprise
// because sharing a queue is a decision about its challenges.

import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/csr/ArrowsSplit";
import { ListPlusIcon } from "@phosphor-icons/react/dist/csr/ListPlus";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { MoreMenu } from "@/components/common/more-menu";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useLocale } from "@/lib/i18n";
import {
  clearQueue,
  generateQueue,
  getQueueDraw,
  listQueueGroups,
  type QueueDraw,
  type QueueGroup,
  splitQueueGroup,
} from "@/lib/queue";
import { queueSummaryValues } from "@/lib/queue-summary";
import { showErrorToast, toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { QueueDrawResult, queueEnd } from "./queue-draw-result";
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
    setGroups(queues.status === "fulfilled" ? queues.value : []);
    const last = lastDraw.status === "fulfilled" ? lastDraw.value : null;
    setDraw(last?.canRedraw ? last.draw : null);
  }, [canAdmin, t]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means new queues.
  useEffect(() => {
    void load();
  }, [load, revision]);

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
      {draw && <QueueDrawResult draw={draw} onChanged={load} />}
      {enterprises.map((enterprise) => (
        <EnterpriseQueuesCard
          key={enterprise.enterpriseId}
          enterprise={enterprise}
          draw={draw}
          onChanged={load}
        />
      ))}
    </div>
  );
}

function EnterpriseQueuesCard({
  enterprise,
  draw,
  onChanged,
}: {
  enterprise: EnterpriseQueues;
  draw: QueueDraw | null;
  onChanged: () => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [creating, setCreating] = useState(false);
  const { open: editorOpen, value: editorShown, key: editorKey } = useOverlayPresence(creating);
  const [busy, setBusy] = useState(false);
  const [splitQueueId, setSplitQueueId] = useState<number | null>(null);
  const [clearQueueId, setClearQueueId] = useState<number | null>(null);
  const [queueActionBusyId, setQueueActionBusyId] = useState<number | null>(null);

  const { enterpriseId } = enterprise;
  const availableChallenges = enterprise.queues
    .filter((queue) => !queue.shared && !queue.evaluationStarted)
    .flatMap((queue) => queue.challenges);
  const canAddSharedQueue = availableChallenges.length > 1;

  const queueName = (id: number | null) =>
    enterprise.queues.find((queue) => queue.id === id)?.displayName ?? "";

  const endOf = (id: number) => {
    const drawn = draw?.queues.find((queue) => queue.queueGroupId === id);
    return drawn ? `, ${queueEnd(drawn, t, language)}` : "";
  };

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
      <ul className="divide-border divide-y">
        {enterprise.queues.map((queue) => (
          <li key={queue.id} className="list-row group/row flex min-h-14 items-center gap-3">
            <Link
              href={`/queue/queues/${queue.id}`}
              className="row-target flex min-w-0 flex-1 items-center gap-3 py-2"
            >
              {queue.shared && (
                <StackIcon
                  className="text-muted-foreground size-4 shrink-0"
                  aria-label={t("sharedQueueLabel")}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate type-label">{queue.displayName}</p>
                {queue.challenges.length > 1 && (
                  <p className="truncate type-meta">
                    {queue.challenges.map((challenge) => challenge.title).join(", ")}
                  </p>
                )}
                <p className="truncate type-meta tabular-nums">
                  {t(
                    queue.challenges.length > 1 ? "queueSummary" : "queueSummaryWithoutChallenges",
                    queueSummaryValues(t, {
                      challenges: queue.challenges.length,
                      rooms: queue.rooms.length,
                      teams: queue.teams,
                    }),
                  )}
                  {endOf(queue.id)}
                </p>
              </div>
            </Link>
            <div className="flex shrink-0 items-center gap-1">
              <MoreMenu
                variant="ghost"
                size="icon-xs"
                disabled={busy || queueActionBusyId !== null}
                label={t("rowActionsAria", { name: queue.displayName })}
                revealOnRowHover
                className="[&_svg]:size-4!"
              >
                <DropdownMenuItem onSelect={() => void generateOneQueue(queue.id)}>
                  <ListPlusIcon className="size-4" aria-hidden="true" />
                  {t("generateQueue")}
                </DropdownMenuItem>
                {queue.shared && !queue.evaluationStarted && (
                  <DropdownMenuItem onSelect={() => setSplitQueueId(queue.id)}>
                    <ArrowsSplitIcon className="size-4" aria-hidden="true" />
                    {t("splitSharedQueue")}
                  </DropdownMenuItem>
                )}
                {!queue.evaluationStarted && (
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setClearQueueId(queue.id)}
                  >
                    <TrashIcon className="size-4" aria-hidden="true" />
                    {t("clearQueue")}
                  </DropdownMenuItem>
                )}
              </MoreMenu>
            </div>
          </li>
        ))}
      </ul>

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
