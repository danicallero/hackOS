"use client";

// The all-queues management view (H46) — the "Queues" tab of queue
// operations, the queue-keyed projection of what the "Rooms" tab shows
// room-keyed. Scope is the caller's authority: a queue/sponsor administrator
// manages every queue on the platform, a sponsor representative only their own
// enterprises'. A queue serving no room is only visible here.
//
// Grouped by enterprise on purpose. Shared-queue configuration is a decision
// about which challenges belong together, and one enterprise may have several
// shared queues. The add action therefore sits on the enterprise row while
// each existing shared queue owns its own split action.
//
// Naming and merging live here rather than on the enterprise profile so an
// admin does not have to know which enterprise to open first.

import type { Question } from "@hackos/shared/questions";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { PageSection } from "@/components/common/page-section";
import {
  JudgingPanelBuilder,
  normalizeQuestions,
  TryJudgingForm,
} from "@/components/common/questionnaire-builder";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useLocale } from "@/lib/i18n";
import {
  clearQueue,
  generateQueue,
  listQueueGroups,
  type MergedPanelPreview,
  mergeQueueGroups,
  previewQueueGroupMerge,
  type QueueGroup,
  splitQueueGroup,
  updateQueueGroup,
} from "@/lib/queue";
import { queueSummaryValues } from "@/lib/queue-summary";
import { showErrorToast, toast } from "@/lib/toast";

type Stage = "idle" | "pick" | "review";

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

export function QueuesPanel() {
  const { t } = useLocale();
  const [groups, setGroups] = useState<QueueGroup[] | null>(null);
  useScrollRestoration("queue-queues-list:scroll", groups !== null);

  const load = useCallback(async () => {
    try {
      setGroups(await listQueueGroups());
    } catch (err) {
      showErrorToast(err, t("couldNotLoadQueues"), { compactTitle: t("queueTeamQueues") });
      setGroups([]);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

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
      {enterprises.map((enterprise) => (
        <EnterpriseQueuesCard
          key={enterprise.enterpriseId}
          enterprise={enterprise}
          onChanged={load}
        />
      ))}
    </div>
  );
}

/** One enterprise: its available challenges and the queues it runs. */
function EnterpriseQueuesCard({
  enterprise,
  onChanged,
}: {
  enterprise: EnterpriseQueues;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [stage, setStage] = useState<Stage>("idle");
  const [picked, setPicked] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<MergedPanelPreview | null>(null);
  const [reviewQuestions, setReviewQuestions] = useState<Question[]>([]);
  const [busy, setBusy] = useState(false);
  const [splitQueueId, setSplitQueueId] = useState<number | null>(null);
  const [clearQueueId, setClearQueueId] = useState<number | null>(null);
  const [queueActionBusyId, setQueueActionBusyId] = useState<number | null>(null);

  const { enterpriseId } = enterprise;
  const availableChallenges = enterprise.queues
    .filter((queue) => !queue.shared && !queue.evaluationStarted)
    .flatMap((queue) => queue.challenges);
  const canAddSharedQueue = availableChallenges.length > 1;

  const startConfiguring = () => {
    setPicked(availableChallenges.map((challenge) => challenge.id));
    setName(t("sharedQueueDefaultName", { enterprise: enterprise.enterpriseName }));
    setPreview(null);
    setReviewQuestions([]);
    setStage("pick");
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

  const toReview = () =>
    guard(async () => {
      const nextPreview = await previewQueueGroupMerge(enterpriseId, picked);
      setPreview(nextPreview);
      setReviewQuestions(nextPreview.questions);
      setStage("review");
    });

  const confirm = () =>
    guard(async () => {
      if (!preview) return;
      const merged = await mergeQueueGroups(enterpriseId, {
        challengeIds: picked,
        displayName: name.trim(),
      });
      const normalized = normalizeQuestions(reviewQuestions);
      if (JSON.stringify(normalized) !== JSON.stringify(preview.questions)) {
        await updateQueueGroup(merged.id, { criteria: normalized });
      }
      setStage("idle");
      toast.success(t("sharedQueueCreated"), { compactTitle: t("toastShareQueue") });
    });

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
            onClick={startConfiguring}
            disabled={busy || queueActionBusyId !== null}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("addSharedQueue")}
          </Button>
        ) : undefined
      }
    >
      {stage === "idle" && (
        // docs/ui-standard.md §1, T1s grouped: hairline rows under each company, no box
        // inside a box; the whole row opens the queue and "⋯" appears on hover.
        <ul className="divide-border/60 divide-y">
          {enterprise.queues.map((queue) => (
            <li
              key={queue.id}
              className="group/row hover:bg-muted/50 flex min-h-14 items-center gap-3 px-2 transition-colors"
            >
              <Link
                href={`/queue/queues/${queue.id}`}
                className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-control py-2 outline-none focus-visible:ring-2"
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
                    <p className="text-muted-foreground truncate text-meta">
                      {queue.challenges.map((challenge) => challenge.title).join(", ")}
                    </p>
                  )}
                  <p className="text-muted-foreground truncate text-meta tabular-nums">
                    {t(
                      queue.challenges.length > 1
                        ? "queueSummary"
                        : "queueSummaryWithoutChallenges",
                      queueSummaryValues(t, {
                        challenges: queue.challenges.length,
                        rooms: queue.rooms.length,
                        teams: queue.teams,
                      }),
                    )}
                  </p>
                </div>
              </Link>
              <div className="flex shrink-0 items-center gap-1">
                {queue.shared && (
                  <Button
                    variant="outline"
                    disabled={busy || queueActionBusyId !== null || queue.evaluationStarted}
                    onClick={() => setSplitQueueId(queue.id)}
                  >
                    {t("splitSharedQueue")}
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      variant="ghost"
                      size="icon-xs"
                      disabled={busy || queueActionBusyId !== null}
                      label={t("queueActions")}
                      className="opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
                    >
                      <DotsThreeIcon className="size-4" aria-hidden="true" />
                    </IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => void generateOneQueue(queue.id)}>
                      <ArrowsClockwiseIcon className="size-4" aria-hidden="true" />
                      {t("generateQueue")}
                    </DropdownMenuItem>
                    {!queue.evaluationStarted && (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setClearQueueId(queue.id)}
                      >
                        <TrashIcon className="size-4" aria-hidden="true" />
                        {t("clearQueue")}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={stage !== "idle"}
        onOpenChange={(open) => {
          if (!open && !busy) setStage("idle");
        }}
        title={t("addSharedQueue")}
        description={t("addSharedQueueDescription")}
        size="xl"
      >
        {stage === "pick" && (
          <div className="space-y-(--page-section-gap) pb-1">
            <h3 className="type-section-title">{t("sharedQueueStepChoose")}</h3>
            <div className="space-y-2">
              <Label htmlFor={`queue-name-${enterpriseId}`}>{t("queueName")}</Label>
              <Input
                id={`queue-name-${enterpriseId}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <div>
                <Label>{t("challengesInThisQueue")}</Label>
                <p className="text-muted-foreground mt-1 text-sm">
                  {t("sharedQueueChallengeDescription")}
                </p>
              </div>
              <ul className="divide-border divide-y rounded-control border">
                {availableChallenges.map((challenge) => (
                  <li key={challenge.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Checkbox
                      id={`queue-challenge-${challenge.id}`}
                      checked={picked.includes(challenge.id)}
                      onCheckedChange={(on) =>
                        setPicked((current) =>
                          on
                            ? [...current, challenge.id]
                            : current.filter((id) => id !== challenge.id),
                        )
                      }
                    />
                    <Label
                      htmlFor={`queue-challenge-${challenge.id}`}
                      className="min-w-0 flex-1 truncate font-normal"
                    >
                      {challenge.title}
                    </Label>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStage("idle")} disabled={busy}>
                {t("cancel")}
              </Button>
              <Button
                onClick={() => void toReview()}
                disabled={busy || picked.length < 2 || !name.trim()}
                loading={busy}
              >
                {t("continue")}
              </Button>
            </div>
          </div>
        )}

        {stage === "review" && preview && (
          <div className="space-y-(--page-section-gap) pb-1">
            <h3 className="type-section-title">{t("sharedQueueStepReview")}</h3>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>{t("mergedJudgingForm")}</Label>
                <TryJudgingForm title={name} questions={reviewQuestions} />
              </div>
              <p className="text-muted-foreground mt-1 text-sm text-pretty">
                {t("sharedQueueReviewDescription")}
              </p>
            </div>
            <JudgingPanelBuilder
              value={reviewQuestions}
              onChange={setReviewQuestions}
              disabled={busy}
            />
            {preview.renamedKeys.length > 0 && (
              <ul className="text-muted-foreground space-y-1 text-xs">
                {preview.renamedKeys.map((renamed) => (
                  <li key={`${renamed.from}-${renamed.to}`}>
                    {t("questionKeyRenamed", { key: renamed.to })}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStage("pick")} disabled={busy}>
                {t("back")}
              </Button>
              <Button onClick={() => void confirm()} disabled={busy} loading={busy}>
                {t("createSharedQueue")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <AlertModal
        open={splitQueueId !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setSplitQueueId(null);
        }}
        title={t("splitSharedQueueTitle")}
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
        title={t("clearQueueTitle")}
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
