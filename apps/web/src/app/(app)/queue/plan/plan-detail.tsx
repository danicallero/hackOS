"use client";

import { turnsOfRooms } from "@hackos/shared/judging-plan";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId, useState } from "react";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { IconButton } from "@/components/ui/icon-button";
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
import { PlanCompare } from "./plan-compare";
import {
  type PlanQueueView,
  type PlanRoomView,
  type PlanView,
  planInput,
  type QueueField,
} from "./plan-model";
import { PlanNumber } from "./plan-number";
import { shortNumber } from "./plan-text";
import { TrialMark } from "./trial-mark";

/** H29, H39: a queue of the plan. Each change counts at once, so there is nothing to save. */

const NEW_ROOM = "new";

export interface PlanEditing {
  rename: (id: number, name: string) => void;
  remove: (queueId: number) => void;
  editQueue: (id: number, field: QueueField, value: number) => void;
  setRooms: (queue: PlanQueueView, count: number) => void;
  moveRoom: (roomId: number, queueId: number) => void;
  leaveRoom: (roomId: number) => void;
  addTrialRoom: (queueId: number) => void;
}

function TrialName({
  id,
  name,
  bare,
  rename,
}: {
  id: number;
  name: string;
  bare?: boolean;
  rename: PlanEditing["rename"];
}) {
  const { t } = useLocale();
  const field = useId();
  const [text, setText] = useState(name);
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <Label htmlFor={field} className={bare ? "sr-only" : undefined}>
        {t("name")}
      </Label>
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

function RoomLine({
  room,
  turns,
  from,
  time,
  editing,
}: {
  room: PlanRoomView;
  /** Undefined when it takes no more teams. */
  turns: { teams: number; doneIn: number } | undefined;
  /** The queue it has in the event, when the plan moves it. */
  from: string | null;
  time: (minutes: number) => string;
  editing: PlanEditing;
}) {
  const { t } = useLocale();
  const facts = turns
    ? `${t("judgingPlanTeams", { count: turns.teams })}, ${t("judgingPlanUntil", { time: time(turns.doneIn) })}`
    : t("judgingPlanRoomStopped");
  return (
    <li className="flex items-center gap-3 border-b py-2">
      <div className="min-w-0 flex-1 space-y-1">
        {room.trial ? (
          <div className="flex items-center gap-2">
            <TrialName id={room.id} name={room.name} bare rename={editing.rename} />
            <TrialMark />
          </div>
        ) : (
          <p className="type-row-title wrap-anywhere">{room.name}</p>
        )}
        <p className="type-meta">
          {facts}
          {room.busy && <span className="block">{t("judgingPlanRoomBusy")}</span>}
          {from !== null && (
            <span className="block">{t("judgingPlanInTheEvent", { value: from })}</span>
          )}
        </p>
      </div>
      <IconButton
        variant="ghost"
        label={t("judgingPlanTakeAway", { room: room.name })}
        disabled={room.busy}
        onClick={() => editing.leaveRoom(room.id)}
      >
        <XIcon aria-hidden="true" />
      </IconButton>
    </li>
  );
}

function BringRoom({
  rooms,
  onRoom,
  onNew,
}: {
  rooms: { id: number; label: string }[];
  onRoom: (roomId: number) => void;
  onNew: () => void;
}) {
  const { t } = useLocale();
  return (
    <Select
      value=""
      onValueChange={(value) => (value === NEW_ROOM ? onNew() : onRoom(Number(value)))}
    >
      <SelectTrigger className="w-full" aria-label={t("judgingPlanBringRoom")}>
        <SelectValue placeholder={t("judgingPlanBringRoom")} />
      </SelectTrigger>
      <SelectContent>
        {rooms.map((room) => (
          <SelectItem key={room.id} value={String(room.id)}>
            {room.label}
          </SelectItem>
        ))}
        <SelectItem value={NEW_ROOM}>{t("judgingPlanNewRoom")}</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function QueueDetail({
  queue,
  view,
  teamsFixed,
  time,
  editing,
}: {
  queue: PlanQueueView;
  view: PlanView;
  /** The judging has started: the teams left are the ones there are. */
  teamsFixed: boolean;
  time: (minutes: number) => string;
  editing: PlanEditing;
}) {
  const { t, language } = useLocale();
  const { queues, spareRooms } = view;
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
  const input = planInput(queue);
  const turns = turnsOfRooms(input);
  const nameOf = (id: number | null) =>
    queues.find((own) => own.id === id)?.name ?? t("judgingPlanNoQueue");
  const others = [
    ...spareRooms,
    ...queues.flatMap((own) => (own.id === queue.id ? [] : own.rooms)),
  ].filter((room) => !room.busy);
  return (
    <div className="space-y-(--page-section-gap)">
      {queue.trial && <TrialName id={queue.id} name={queue.name} rename={editing.rename} />}
      <PageSection title={t("judgingPlanCompareRooms")}>
        <PlanCompare
          queue={queue}
          view={view}
          time={time}
          onChoose={(count) => editing.setRooms(queue, count)}
        />
      </PageSection>
      <PageSection title={t("judgingPlanItsRooms")}>
        <div className="space-y-3">
          {queue.rooms.length > 0 && (
            <ul>
              {queue.rooms.map((room) => (
                <RoomLine
                  key={room.id}
                  room={room}
                  turns={turns[input.rooms.findIndex((own) => own.id === room.id)]}
                  from={room.movedFrom === undefined ? null : nameOf(room.movedFrom)}
                  time={time}
                  editing={editing}
                />
              ))}
            </ul>
          )}
          <BringRoom
            rooms={others.map((room) => ({
              id: room.id,
              label: `${room.name} (${nameOf(room.queueId)})`,
            }))}
            onRoom={(roomId) => editing.moveRoom(roomId, queue.id)}
            onNew={() => editing.addTrialRoom(queue.id)}
          />
        </div>
      </PageSection>
      <PageSection title={t("judgingPlanTeamsAndTimes")}>
        <div className="grid grid-cols-2 items-start gap-4 pt-2">
          {field("teams", t("judgingPlanTeamsLabel"), { max: 2000 })}
          {field("doorPlaces", t("judgingPlanDoorLabel"), { max: 20 })}
          {field("presentationMinutes", t("judgingPlanPresentationLabel"), {
            min: 0.5,
            max: 120,
            step: 0.5,
          })}
          {field("preparationMinutes", t("judgingPlanPreparationLabel"), { max: 30, step: 0.5 })}
        </div>
        {queue.observed && <Hint className="mt-2">{t("judgingPlanObserved")}</Hint>}
        {queue.shared && <Hint className="mt-2">{t("judgingPlanSharedTimes")}</Hint>}
      </PageSection>
      {queue.trial && (
        <Button variant="outline" onClick={() => editing.remove(queue.id)}>
          <TrashIcon aria-hidden="true" />
          {t("judgingPlanRemoveQueue")}
        </Button>
      )}
    </div>
  );
}
