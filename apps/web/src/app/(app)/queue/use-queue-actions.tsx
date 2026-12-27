"use client";

import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/csr/ArrowsSplit";
import { ListPlusIcon } from "@phosphor-icons/react/dist/csr/ListPlus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import type { RowAction } from "@/components/common/row-actions";
import { useLocale } from "@/lib/i18n";
import { clearQueue, generateQueue, type QueueGroup, splitQueueGroup } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { SharedQueueEditor } from "./shared-queue-editor";

/** H46: what can be done with a queue of the event. It never reads the plan. */
export function useQueueActions(queues: QueueGroup[], onChanged: () => Promise<void>) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [splitting, setSplitting] = useState<QueueGroup | null>(null);
  const [clearing, setClearing] = useState<QueueGroup | null>(null);
  const [sharing, setSharing] = useState<QueueGroup | null>(null);
  const editor = useOverlayPresence(sharing);

  const guard = async (action: () => Promise<unknown>, onError: (err: unknown) => void) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };
  const generate = (queue: QueueGroup) =>
    guard(
      async () => {
        const result = await generateQueue(queue.id);
        await onChanged();
        toast.success(t("queueGenerated", { count: result.inserted + result.revived }), {
          compactTitle: t("generateQueues"),
        });
      },
      (err) =>
        showErrorToast(err, t("couldNotGenerateQueues"), { compactTitle: t("generateQueues") }),
    );
  const clear = (queue: QueueGroup) =>
    guard(
      async () => {
        await clearQueue(queue.id);
        setClearing(null);
        await onChanged();
        toast.success(t("queueCleared"), { compactTitle: t("clearQueue") });
      },
      (err) => showErrorToast(err, t("couldNotClearQueue"), { compactTitle: t("clearQueue") }),
    );
  const split = (queue: QueueGroup) =>
    guard(
      async () => {
        await splitQueueGroup(queue.enterpriseId, queue.id);
        await onChanged();
        setSplitting(null);
      },
      (err) => showErrorToast(err, t("couldNotSaveQueue"), { compactTitle: t("toastSaveQueue") }),
    );

  const challengesToShare = (enterpriseId: number) =>
    queues
      .filter(
        (queue) => queue.enterpriseId === enterpriseId && !queue.shared && !queue.evaluationStarted,
      )
      .flatMap((queue) => queue.challenges);

  return {
    busy,
    canShare: (enterpriseId: number) => challengesToShare(enterpriseId).length > 1,
    /** Any queue of the company. */
    share: setSharing,
    actionsFor: (queue: QueueGroup): RowAction[] => [
      {
        id: "generate",
        label: t("generateQueue"),
        icon: <ListPlusIcon aria-hidden="true" />,
        disabled: busy,
        onSelect: () => void generate(queue),
      },
      ...(queue.shared && !queue.evaluationStarted
        ? [
            {
              id: "split",
              label: t("splitSharedQueue"),
              icon: <ArrowsSplitIcon aria-hidden="true" />,
              disabled: busy,
              onSelect: () => setSplitting(queue),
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
              disabled: busy,
              onSelect: () => setClearing(queue),
            },
          ]),
    ],
    dialogs: (
      <>
        {editor.value && (
          <SharedQueueEditor
            key={editor.key}
            open={editor.open}
            enterprise={{ id: editor.value.enterpriseId, name: editor.value.enterpriseName }}
            challenges={challengesToShare(editor.value.enterpriseId)}
            onClose={() => setSharing(null)}
            onCreated={onChanged}
          />
        )}
        <AlertModal
          open={splitting !== null}
          onOpenChange={(open) => {
            if (!open && !busy) setSplitting(null);
          }}
          title={t("splitSharedQueueTitle", { name: splitting?.displayName ?? "" })}
          description={t("splitSharedQueueDesc")}
          cancelLabel={t("cancel")}
          confirmLabel={t("splitSharedQueue")}
          destructive
          pending={busy}
          onConfirm={() => splitting && void split(splitting)}
        />
        <AlertModal
          open={clearing !== null}
          onOpenChange={(open) => {
            if (!open && !busy) setClearing(null);
          }}
          title={t("clearQueueTitle", { name: clearing?.displayName ?? "" })}
          description={t("clearQueueDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("clearQueue")}
          destructive
          pending={busy}
          onConfirm={() => clearing && void clear(clearing)}
        />
      </>
    ),
  };
}

export type QueueActions = ReturnType<typeof useQueueActions>;
