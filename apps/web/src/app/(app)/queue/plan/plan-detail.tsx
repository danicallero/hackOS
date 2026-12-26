"use client";

import type { PlannedQueue } from "@hackos/shared/judging-plan";
import { DoorIcon } from "@phosphor-icons/react/dist/csr/Door";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useId, useState } from "react";
import { FigureList } from "@/components/common/figure-list";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocale } from "@/lib/i18n";
import type { PlanQueueView, PlanRoomView, QueueField } from "./plan-model";
import { PlanNumber } from "./plan-number";
import { shortNumber } from "./plan-text";
import { TrialMark } from "./trial-mark";

/** Everything here changes the plan at once, so there is nothing to save. */

const NONE = "none";

export interface PlanEditing {
  rename: (id: number, name: string) => void;
  remove: (id: number) => void;
  editQueue: (id: number, field: QueueField, value: number) => void;
  moveRoom: (id: number, queueId: number | null) => void;
  addRoom: (queueId: number) => void;
}

function TrialName({
  id,
  name,
  rename,
}: {
  id: number;
  name: string;
  rename: PlanEditing["rename"];
}) {
  const { t } = useLocale();
  const field = useId();
  const [text, setText] = useState(name);
  return (
    <div className="space-y-2">
      <Label htmlFor={field}>{t("name")}</Label>
      <Input
        id={field}
        maxLength={120}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          if (event.target.value.trim()) rename(id, event.target.value.trim());
        }}
        onBlur={() => setText(name)}
      />
    </div>
  );
}

function RemoveTrial({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <Button variant="outline" onClick={onRemove}>
      <TrashIcon aria-hidden="true" />
      {label}
    </Button>
  );
}

function PlaceSelect({
  label,
  value,
  options,
  disabled,
  hint,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  hint?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} disabled={disabled} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          className="w-full"
          aria-describedby={hint ? `${id}-hint` : undefined}
        >
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <Hint id={`${id}-hint`}>{hint}</Hint>}
    </div>
  );
}

export function QueueDetail({
  queue,
  planned,
  rooms,
  teamsFixed,
  time,
  editing,
}: {
  queue: PlanQueueView;
  planned: PlannedQueue | undefined;
  /** Every other room, to bring one here. */
  rooms: PlanRoomView[];
  /** The judging has started: the teams left are the ones there are. */
  teamsFixed: boolean;
  time: (minutes: number) => string;
  editing: PlanEditing;
}) {
  const { t, language } = useLocale();
  const field = (
    name: QueueField,
    label: string,
    limits: { min?: number; max: number; step?: number },
  ) => {
    const real = queue.real[name];
    return (
      <PlanNumber
        label={label}
        value={queue[name]}
        {...limits}
        hint={
          real === undefined
            ? undefined
            : t("judgingPlanInTheEvent", { value: shortNumber(real, language) })
        }
        disabled={name === "teams" && teamsFixed}
        onChange={(value) => editing.editQueue(queue.id, name, value)}
      />
    );
  };
  const end = planned?.finishesIn ?? null;
  return (
    <div className="space-y-(--space-within-section)">
      {queue.trial && <TrialName id={queue.id} name={queue.name} rename={editing.rename} />}
      <div className="grid grid-cols-2 items-start gap-4">
        {field("teams", t("judgingPlanTeamsLabel"), { max: 2000 })}
        {field("doorPlaces", t("judgingPlanDoorLabel"), { max: 20 })}
        {field("presentationMinutes", t("judgingPlanPresentationLabel"), {
          min: 0.5,
          max: 120,
          step: 0.5,
        })}
        {field("preparationMinutes", t("judgingPlanPreparationLabel"), { max: 30, step: 0.5 })}
      </div>
      {queue.observed && <Hint>{t("judgingPlanObserved")}</Hint>}
      {queue.shared && <Hint>{t("judgingPlanSharedTimes")}</Hint>}
      <FigureList
        size="sm"
        divided
        items={[
          {
            label: t("judgingPlanRoomsLabel"),
            value: queue.rooms.map((room) => room.name).join(", ") || t("judgingPlanNoRoomYet"),
          },
          {
            label: t("judgingPlanNeededLabel"),
            value: planned?.roomsNeeded ?? t("judgingPlanUnknown"),
          },
          {
            label: t("judgingPlanEndLabel"),
            value: end === null ? t("judgingPlanNoRoomYet") : time(end),
          },
        ]}
      />
      {rooms.length > 0 && (
        <PlaceSelect
          label={t("judgingPlanBringRoom")}
          value=""
          options={rooms.map((room) => ({ value: String(room.id), label: room.name }))}
          onChange={(roomId) => editing.moveRoom(Number(roomId), queue.id)}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => editing.addRoom(queue.id)}>
          <PlusIcon aria-hidden="true" />
          {t("judgingPlanAddRoom")}
        </Button>
        {queue.trial && (
          <RemoveTrial
            label={t("judgingPlanRemoveQueue")}
            onRemove={() => editing.remove(queue.id)}
          />
        )}
      </div>
    </div>
  );
}

export function RoomDetail({
  room,
  queues,
  editing,
}: {
  room: PlanRoomView;
  queues: PlanQueueView[];
  editing: PlanEditing;
}) {
  const { t } = useLocale();
  const nameOf = (id: number | null) =>
    queues.find((queue) => queue.id === id)?.name ?? t("judgingPlanSpareRooms");
  const hint = room.busy
    ? t("judgingPlanRoomBusy")
    : room.movedFrom === undefined
      ? undefined
      : t("judgingPlanInTheEvent", { value: nameOf(room.movedFrom) });
  return (
    <div className="space-y-(--space-within-section)">
      {room.trial && <TrialName id={room.id} name={room.name} rename={editing.rename} />}
      <PlaceSelect
        label={t("judgingPlanRoomQueue")}
        value={room.queueId === null ? NONE : String(room.queueId)}
        disabled={room.busy}
        hint={hint}
        options={[
          { value: NONE, label: t("judgingPlanSpareRooms") },
          ...queues.map((queue) => ({ value: String(queue.id), label: queue.name })),
        ]}
        onChange={(queueId) => editing.moveRoom(room.id, queueId === NONE ? null : Number(queueId))}
      />
      {room.queueId !== null && <Hint>{t("judgingPlanRoomDoor", { count: room.doorPlaces })}</Hint>}
      {room.stopped && <Hint>{t("judgingPlanRoomStopped")}</Hint>}
      {room.trial && (
        <RemoveTrial label={t("judgingPlanRemoveRoom")} onRemove={() => editing.remove(room.id)} />
      )}
    </div>
  );
}

export function PlanDetail({
  open,
  title,
  kind,
  trial,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  kind: "queue" | "room";
  trial: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <SidePanelEditor
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      icon={kind === "queue" ? StackIcon : DoorIcon}
      state={trial ? <TrialMark /> : undefined}
      cancel={false}
      fitContent
    >
      {children}
    </SidePanelEditor>
  );
}
