"use client";

import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";
import {
  eventChanges,
  isConflict,
  type PlanChange,
  type PlanDraft,
  type PlanView,
  settleConflicts,
} from "./plan-model";
import { shortNumber } from "./plan-text";
import { TrialMark } from "./trial-mark";
import { TrialName, type TrialNaming } from "./trial-name";

const FIELD = {
  doorPlaces: "judgingPlanDoorLabel",
  presentationMinutes: "judgingPlanPresentationLabel",
  preparationMinutes: "judgingPlanPreparationLabel",
} as const;

function ChangeRow({
  name,
  detail,
  from,
  to,
}: Record<"name" | "from" | "to", string> & { detail: string }) {
  const { t } = useLocale();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-baseline gap-3 border-b py-2 text-sm last:border-b-0">
      <span className="min-w-0 wrap-anywhere">
        {name}
        <span className="block type-meta">{detail}</span>
      </span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground">
          <span className="sr-only">{t("judgingPlanBefore")} </span>
          {from}
        </span>
        <ArrowRightIcon aria-hidden="true" className="size-3.5 shrink-0 self-center" />
        <span className="font-medium">
          <span className="sr-only">{t("judgingPlanAfter")} </span>
          {to}
        </span>
      </span>
    </li>
  );
}

export function PlanReview({
  open,
  data,
  draft,
  view,
  pending,
  error,
  naming,
  onDraft,
  onClose,
  onApply,
}: {
  open: boolean;
  data: JudgingPlannerData;
  draft: PlanDraft;
  view: PlanView;
  pending: boolean;
  error: string | null;
  naming: TrialNaming;
  onDraft: (draft: PlanDraft) => void;
  onClose: () => void;
  onApply: (trialRoomIds: ReadonlySet<number>) => void;
}) {
  const { t, language } = useLocale();
  const field = useId();
  const [created, setCreated] = useState<ReadonlySet<number>>(new Set());
  const all = eventChanges(data, draft);
  const conflicts = all.filter(isConflict);
  const changes = all.filter((change) => !isConflict(change));

  const roomName = (id: number) =>
    [...view.queues.flatMap((queue) => queue.rooms), ...view.spareRooms].find(
      (room) => room.id === id,
    )?.name ?? "";
  const queueName = (id: number | null) =>
    data.queues.find((queue) => queue.id === id)?.name ?? t("judgingPlanNoQueue");
  const describe = (change: PlanChange) =>
    change.kind === "room"
      ? {
          name: roomName(change.roomId),
          detail: t("judgingPlanRoomQueue"),
          from: queueName(change.now),
          to: queueName(change.to),
        }
      : {
          name: queueName(change.queueId),
          detail: t(FIELD[change.field]),
          from: shortNumber(change.now, language),
          to: shortNumber(change.to, language),
        };
  const rows = (list: PlanChange[]) => (
    <ul>
      {list.map((change) => (
        <ChangeRow
          key={
            change.kind === "room" ? `room-${change.roomId}` : `${change.queueId}-${change.field}`
          }
          {...describe(change)}
        />
      ))}
    </ul>
  );
  const count = changes.length + created.size;
  const leftOut = view.queues.filter((queue) => queue.trial).map((queue) => queue.name);

  return (
    <Modal
      open={open}
      pending={pending}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("judgingPlanApply")}
      description={t("judgingPlanApplyHelp")}
      footer={
        <>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <SubmitButton
            pending={pending}
            disabled={count === 0 || conflicts.length > 0}
            onClick={() => onApply(created)}
          >
            {t("judgingPlanApplyCount", { count })}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-(--space-within-section)">
        {error && conflicts.length === 0 && <ContextualError message={error} />}
        {conflicts.length > 0 && (
          <div className="space-y-2">
            <Alert variant="warning" title={t("judgingPlanConflicts")}>
              {t("judgingPlanConflictsHelp")}
            </Alert>
            {rows(conflicts)}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => onDraft(settleConflicts(draft, data, "event"))}
              >
                {t("judgingPlanKeepEvent")}
              </Button>
              <Button
                variant="outline"
                onClick={() => onDraft(settleConflicts(draft, data, "plan"))}
              >
                {t("judgingPlanKeepPlan")}
              </Button>
            </div>
          </div>
        )}
        {changes.length > 0 && rows(changes)}
        {changes.length === 0 && conflicts.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("judgingPlanNothingToApply")}</p>
        )}
        {draft.trialRooms.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="type-label">{t("judgingPlanCreateRooms")}</legend>
            {draft.trialRooms.map((room) => {
              const queueId = room.queueId !== null && room.queueId > 0 ? room.queueId : null;
              return (
                <div key={room.id} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`${field}-${room.id}`}
                      checked={created.has(room.id)}
                      disabled={pending}
                      onCheckedChange={(checked) => {
                        const next = new Set(created);
                        if (checked === true) next.add(room.id);
                        else next.delete(room.id);
                        setCreated(next);
                      }}
                    />
                    <Label htmlFor={`${field}-${room.id}`} className="font-normal">
                      {queueId === null
                        ? t("judgingPlanCreateSpareRoom", { room: room.name })
                        : t("judgingPlanCreateRoom", {
                            room: room.name,
                            queue: queueName(queueId),
                          })}
                    </Label>
                  </div>
                  {created.has(room.id) && (
                    <TrialName
                      id={room.id}
                      name={room.name}
                      bare
                      disabled={pending}
                      naming={naming}
                    />
                  )}
                </div>
              );
            })}
          </fieldset>
        )}
        {leftOut.length > 0 && (
          <div className="flex flex-wrap items-baseline gap-2 text-sm text-muted-foreground">
            <TrialMark />
            <p>{t("judgingPlanLeftOut", { queues: leftOut.join(", ") })}</p>
          </div>
        )}
        <p className="type-meta">{t("judgingPlanNotApplied")}</p>
      </div>
    </Modal>
  );
}
