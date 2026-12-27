"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useRef, useState } from "react";
import { useRejectionShake } from "@/components/auth/use-rejection-shake";
import { Disclosure } from "@/components/common/disclosure-button";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { Modal } from "@/components/common/modal";
import { RowList } from "@/components/common/page-section";
import { SegmentedControl } from "@/components/common/segmented-control";
import { SortableArea } from "@/components/common/sortable-area";
import { StarButton } from "@/components/common/star-button";
import { ChangingNumber } from "@/components/projects/changing-number";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Surface } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { useArrival } from "@/hooks/use-arrival";
import { useTravel } from "@/hooks/use-travel";
import { useLocale } from "@/lib/i18n";
import { SAMPLE_PEOPLE } from "./samples";

export function MenuTry() {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">{t("more")}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem>
          <PencilSimpleIcon aria-hidden="true" />
          {t("rename")}
        </DropdownMenuItem>
        <DropdownMenuItem>
          <CopyIcon aria-hidden="true" />
          {t("duplicate")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function HintTry() {
  const { t } = useLocale();
  return (
    <div className="flex gap-1">
      <IconButton variant="ghost" label={t("rename")}>
        <PencilSimpleIcon aria-hidden="true" />
      </IconButton>
      <IconButton variant="ghost" label={t("duplicate")}>
        <CopyIcon aria-hidden="true" />
      </IconButton>
      <IconButton variant="ghost" label={t("deleteAction")}>
        <TrashIcon aria-hidden="true" />
      </IconButton>
    </div>
  );
}

export function DialogTry() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("editProject")}
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t("editProject")}
        footer={<Button onClick={() => setOpen(false)}>{t("saveChanges")}</Button>}
      >
        <p className="text-sm">Open Campus</p>
      </Modal>
    </>
  );
}

export function PanelTry() {
  const { t } = useLocale();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">{SAMPLE_PEOPLE[0].name}</Button>
      </SheetTrigger>
      <SheetContent className="p-(--inset-overlay)">
        <SheetTitle>{SAMPLE_PEOPLE[0].name}</SheetTitle>
        <SheetDescription>{t("participant")}</SheetDescription>
      </SheetContent>
    </Sheet>
  );
}

export function FoldTry() {
  const { t } = useLocale();
  return (
    <Disclosure label={t("designSystemSampleQuestion1")} className="max-w-prose">
      <p className="text-sm">{t("designSystemSampleAnswer1")}</p>
    </Disclosure>
  );
}

const VIEWS = ["scheduleList", "scheduleCalendar"] as const;

export function ChoiceTry() {
  const { t } = useLocale();
  const [view, setView] = useState<(typeof VIEWS)[number]>("scheduleList");
  return (
    <SegmentedControl
      label={t("viewMenuLabel")}
      value={view}
      onValueChange={setView}
      items={VIEWS.map((value) => ({ value, label: t(value) }))}
    />
  );
}

const TEAMS = ["Open Campus", "Null Pointers", "Lambda Llamas", "Byte Me"];

export function QueueTry() {
  const { t } = useLocale();
  const lists = useRef<HTMLDivElement>(null);
  const [called, setCalled] = useState(1);
  const [teams, setTeams] = useState(TEAMS);
  useTravel(lists, JSON.stringify([called, teams]));
  const columns = [
    { title: "judgingAtDoor", entries: teams.slice(0, called) },
    { title: "judgingQueue", entries: teams.slice(called) },
  ] as const;
  function call() {
    if (called < 2) return setCalled(called + 1);
    setCalled(1);
    setTeams([...teams.slice(1), teams[0]]);
  }
  return (
    <div className="space-y-3">
      <Button variant="outline" onClick={call}>
        {t("call")}
      </Button>
      <div ref={lists} className="grid gap-(--space-within-section) sm:grid-cols-2">
        {columns.map(({ title, entries }) => (
          <div key={title} className="min-w-0">
            <p className="border-b pb-1.5 type-label text-muted-foreground">{t(title)}</p>
            <ul className="min-h-28 divide-y divide-border">
              {entries.map((team) => (
                <li key={team} data-travels={team} className="relative py-2 text-sm">
                  {team}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ArrivalTry() {
  const { t } = useLocale();
  const name = useRef<HTMLParagraphElement>(null);
  const [team, setTeam] = useState(0);
  useArrival(name, team);
  return (
    <div className="flex items-center gap-6">
      <Button variant="outline" onClick={() => setTeam((team + 1) % TEAMS.length)}>
        {t("bringIn")}
      </Button>
      <p ref={name} className="type-page-title">
        {TEAMS[team]}
      </p>
    </div>
  );
}

export function PositionTry() {
  const { t } = useLocale();
  const [position, setPosition] = useState(4);
  return (
    <div className="flex items-center gap-6">
      <Button variant="outline" onClick={() => setPosition(position > 1 ? position - 1 : 4)}>
        {t("call")}
      </Button>
      <p className="text-center">
        <ChangingNumber value={position} className="type-figure block" />
        <span className="type-meta">{t("queuePositionLabel")}</span>
      </p>
    </div>
  );
}

export function RefusalTry() {
  const { t } = useLocale();
  const card = useRef<HTMLDivElement>(null);
  const [refusal, setRefusal] = useState<object>();
  useRejectionShake(card, refusal);
  return (
    <Surface data-auth-card="" className="max-w-xs">
      <div ref={card} className="space-y-3">
        {refusal && <FieldError>{t("incorrectCredentials")}</FieldError>}
        <Button className="w-full" onClick={() => setRefusal({})}>
          {t("signIn")}
        </Button>
      </div>
    </Surface>
  );
}

export function PressTry() {
  const { t } = useLocale();
  return <Button>{t("saveChanges")}</Button>;
}

export function GapTry() {
  const { t } = useLocale();
  const [teams, setTeams] = useState(TEAMS);
  return (
    <div className="max-w-xs space-y-3">
      <RowList>
        {teams.map((team) => (
          <div key={team} className="flex items-center justify-between gap-2 py-1 text-sm">
            {team}
            <IconButton
              label={`${t("remove")} ${team}`}
              onClick={() => setTeams((now) => now.filter((one) => one !== team))}
            >
              <TrashIcon aria-hidden="true" />
            </IconButton>
          </div>
        ))}
      </RowList>
      <Button
        variant="outline"
        disabled={teams.length === TEAMS.length}
        onClick={() =>
          setTeams((now) => {
            const missing = TEAMS.find((team) => !now.includes(team));
            return TEAMS.filter((team) => team === missing || now.includes(team));
          })
        }
      >
        {t("undo")}
      </Button>
    </div>
  );
}

export function SortTry() {
  const { t } = useLocale();
  const [teams, setTeams] = useState(TEAMS);
  function drop({ active, over }: DragEndEvent) {
    if (!over) return;
    setTeams((now) => arrayMove(now, now.indexOf(`${active.id}`), now.indexOf(`${over.id}`)));
  }
  return (
    <SortableArea onDragEnd={drop}>
      <SortableContext items={teams} strategy={verticalListSortingStrategy}>
        <ul className="max-w-xs divide-y divide-border">
          {teams.map((team) => (
            <li key={team}>
              <SortableItem id={team}>
                {(handle) => (
                  <div className="flex items-center gap-2 py-1 text-sm">
                    <DragHandle {...handle} label={t("dragToReorderAria", { name: team })} />
                    {team}
                  </div>
                )}
              </SortableItem>
            </li>
          ))}
        </ul>
      </SortableContext>
    </SortableArea>
  );
}

export function SwitchTry() {
  const { t } = useLocale();
  const [on, setOn] = useState(false);
  return <Switch aria-label={t("dsMotionSwitch")} checked={on} onCheckedChange={setOn} />;
}

export function StarTry() {
  const { t } = useLocale();
  const [starred, setStarred] = useState(false);
  return (
    <StarButton
      starred={starred}
      label={t("diaryFavourite")}
      onToggle={() => setStarred(!starred)}
    />
  );
}

export function WaitTry() {
  return (
    <div className="flex items-center gap-6">
      <Spinner />
      <div className="w-48 space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}
