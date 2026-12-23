"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, RowList } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { SegmentedControl } from "@/components/common/segmented-control";
import {
  TimeGrid,
  timeAxis,
  timeBlockClass,
  timeBlockTitleClass,
  timeWindows,
} from "@/components/common/time-grid";
import { SCHEDULE_CATEGORY_STYLES } from "@/components/public/schedule-category-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ROOMS = [
  { key: "hall", label: "designSystemSampleRoom" },
  { key: "lab", label: "designSystemSampleLab" },
] as const satisfies readonly { key: string; label: MessageKey }[];

interface Session {
  id: string;
  title: MessageKey;
  room: (typeof ROOMS)[number]["key"];
  start: number;
  end: number;
  kind: keyof typeof SCHEDULE_CATEGORY_STYLES;
}

const SESSIONS: readonly Session[] = [
  {
    id: "opening",
    title: "openingCeremonyPlaceholder",
    room: "hall",
    start: 600,
    end: 660,
    kind: "ceremony",
  },
  {
    id: "talk",
    title: "designSystemSampleTalk",
    room: "hall",
    start: 690,
    end: 735,
    kind: "talk",
  },
  {
    id: "workshop",
    title: "designSystemSampleWorkshop",
    room: "lab",
    start: 690,
    end: 780,
    kind: "workshop",
  },
  { id: "meal", title: "meal", room: "hall", start: 810, end: 900, kind: "meal" },
];

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const hours = (session: Session) => `${clock(session.start)}–${clock(session.end)}`;

export function PlannerSpecimen() {
  const { t } = useLocale();
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const axis = timeAxis(timeWindows([...SESSIONS], { pad: 0 }), 80);
  const roomName = (key: Session["room"]) =>
    t(ROOMS.find((room) => room.key === key)?.label ?? "roomLabel");
  return (
    <>
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("schedule")}
        secondaryActions={
          <SegmentedControl
            label={t("designSystemSampleView")}
            value={view}
            onValueChange={setView}
            items={[
              { value: "calendar", label: t("scheduleCalendar"), icon: CalendarBlankIcon },
              { value: "list", label: t("scheduleList"), icon: ListIcon },
            ]}
          />
        }
      />
      {view === "calendar" ? (
        <TimeGrid
          axis={axis}
          resources={ROOMS.map((room) => ({ key: room.key, label: t(room.label) }))}
          renderResource={(room) =>
            SESSIONS.filter((session) => session.room === room.key).map((session) => {
              const place = axis.place(session.start, session.end);
              const height = Number(place.height);
              return (
                <Popover key={session.id}>
                  <PopoverTrigger
                    className={cn(
                      timeBlockClass(height),
                      SCHEDULE_CATEGORY_STYLES[session.kind],
                      "inset-x-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    )}
                    style={place}
                  >
                    <span className={cn(timeBlockTitleClass(height), "w-full")}>
                      {t(session.title)}
                    </span>
                    <span className="w-full truncate text-xs tabular-nums">{hours(session)}</span>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    aria-label={t(session.title)}
                    className="w-64 space-y-3"
                  >
                    <p className="font-semibold">{t(session.title)}</p>
                    <PropertyList title={t(session.title)} fold={false} compact>
                      <Property label={t("timeLabel")}>{hours(session)}</Property>
                      <Property label={t("roomLabel")}>{roomName(session.room)}</Property>
                    </PropertyList>
                  </PopoverContent>
                </Popover>
              );
            })
          }
        />
      ) : (
        <RowList>
          {SESSIONS.map((session) => (
            <PageRow
              key={session.id}
              href={null}
              title={t(session.title)}
              subtitle={roomName(session.room)}
              trailing={<span className="text-sm tabular-nums">{hours(session)}</span>}
            />
          ))}
        </RowList>
      )}
    </>
  );
}
