"use client";

import type { DayInput } from "@hackos/shared/judging-day";
import { turnsOfRooms } from "@hackos/shared/judging-plan";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId } from "react";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Hint } from "@/components/ui/hint";
import { IconButton } from "@/components/ui/icon-button";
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
import { TrialName, type TrialNaming } from "./trial-name";

/** H29, H39: a queue of the plan. Each change counts at once, so there is nothing to save. */

const NEW_ROOM = "new";

export interface PlanEditing extends TrialNaming {
  remove: (queueId: number) => void;
  editQueue: (id: number, field: QueueField, value: number) => void;
  setRooms: (queue: PlanQueueView, count: number) => void;
  moveRoom: (roomId: number, queueId: number) => void;
  leaveRoom: (roomId: number) => void;
  addTrialRoom: (queueId: number) => void;
  markPopular: (queueId: number, popular: boolean) => void;
}

function RoomLine({
  room,
  turns,
  from,
  editing,
}: {
  room: PlanRoomView;
  /** Undefined when it takes no more teams. */
  turns: { teams: number } | undefined;
  /** The queue it has in the event, when the plan moves it. */
  from: string | null;
  editing: PlanEditing;
}) {
  const { t } = useLocale();
  const facts = turns ? t("judgingPlanTeams", { count: turns.teams }) : t("judgingPlanRoomStopped");
  return (
    <li className="flex items-center gap-3 border-b py-2">
      <div className="min-w-0 flex-1 space-y-1">
        {room.trial ? (
          <div className="flex items-center gap-2">
            <TrialName id={room.id} name={room.name} bare naming={editing} />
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

/** How many teams should wait at each door, and how many people that is. */
function DoorHint({
  places,
  queue,
  peoplePerTeam,
  onUse,
}: {
  places: number;
  queue: PlanQueueView;
  peoplePerTeam: number;
  onUse: (places: number) => void;
}) {
  const { t } = useLocale();
  const people = Math.round(places * peoplePerTeam);
  return (
    <div className="col-span-2 space-y-1" data-plan-door-advice="">
      <Hint>{t("judgingPlanDoorAdvice", { count: places, people })}</Hint>
      {places !== queue.doorPlaces && (
        <Button variant="outline" size="xs" onClick={() => onUse(places)}>
          {t("judgingPlanDoorUse", { count: places })}
        </Button>
      )}
    </div>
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
  days,
  teamsFixed,
  time,
  places,
  editing,
}: {
  queue: PlanQueueView;
  view: PlanView;
  /** What the end of each queue is worked out from. */
  days: DayInput;
  /** The judging has started: the teams left are the ones there are. */
  teamsFixed: boolean;
  time: (minutes: number) => string;
  /** Teams that should wait at each door. Undefined until it is worked out. */
  places: number | undefined;
  editing: PlanEditing;
}) {
  const { t, language } = useLocale();
  const popular = useId();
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
      {queue.trial && <TrialName id={queue.id} name={queue.name} naming={editing} />}
      <PageSection title={t("judgingPlanCompareRooms")}>
        <PlanCompare
          queue={queue}
          view={view}
          days={days}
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
          {queue.simulated && !queue.mandatory && (
            <div className="col-span-2 flex items-center gap-2">
              <Checkbox
                id={popular}
                checked={queue.popular}
                onCheckedChange={(checked) => editing.markPopular(queue.id, checked === true)}
              />
              <Label htmlFor={popular} className="font-normal">
                {t("judgingPlanPopular")}
              </Label>
            </div>
          )}
          {places !== undefined && queue.rooms.length > 0 && queue.teams > 0 && (
            <DoorHint
              places={places}
              queue={queue}
              peoplePerTeam={view.peoplePerTeam}
              onUse={(count) => editing.editQueue(queue.id, "doorPlaces", count)}
            />
          )}
          {field("presentationMinutes", t("judgingPlanPresentationLabel"), {
            min: 0.5,
            max: 120,
            step: 0.5,
          })}
          {field("preparationMinutes", t("judgingPlanPreparationLabel"), { max: 30, step: 0.5 })}
        </div>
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
