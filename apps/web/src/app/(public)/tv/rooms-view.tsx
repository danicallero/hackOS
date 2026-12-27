"use client";

import { resolveRoom } from "@hackos/shared/localized-text";
import { nextToCall } from "@hackos/shared/queue-ladder";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicAnnouncement, PublicEvent } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { type Translate, useLocale } from "@/lib/i18n";
import type { QueueEntry, RoomView } from "@/lib/queue";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { CountdownHeader } from "./countdown-header";
import { MarqueeText } from "./marquee-text";
import { RotationProgress } from "./rotation-progress";
import { TV_TONE, type TvTone } from "./tv-blocks";
import { TvEmpty, TvHeader, TvScreen } from "./tv-screen";

/** Past this, cards drop under a readable size. */
export const ROOMS_PER_PAGE = 15;
/** A notice takes the height of a row of rooms, and portrait fits fewer side by side. */
const FEWER_ROOMS_PER_PAGE = 10;
/** The width a room needs for its text, in em of the grid's own font size. */
const ROOM_WIDTH_EM = 23;
const PAGE_MS = 15_000;
const SEAM = "gap-[0.3em]";
const GROUP_SEAM = "gap-[1em]";

export interface RoomGroup {
  id: string;
  challenge: RoomView["challenge"];
  rooms: RoomView[];
}

/**
 * H46: keyed by queue group, not challenge, because several challenges can feed one shared queue.
 */
export function groupRoomsByQueue(rooms: RoomView[]): RoomGroup[] {
  const order: string[] = [];
  const groups = new Map<string, RoomGroup>();
  for (const room of rooms) {
    const key = room.challenge ? `queue-${room.challenge.queue_group_id}` : `room-${room.room.id}`;
    let group = groups.get(key);
    if (!group) {
      group = { id: key, challenge: room.challenge, rooms: [] };
      groups.set(key, group);
      order.push(key);
    }
    group.rooms.push(room);
  }
  return order.map((key) => groups.get(key) as RoomGroup);
}

/** A shared queue is never split across pages. */
export function paginateGroups(groups: RoomGroup[], perPage = ROOMS_PER_PAGE): RoomGroup[][] {
  const pages: RoomGroup[][] = [];
  let current: RoomGroup[] = [];
  let count = 0;
  for (const group of groups) {
    const size = group.rooms.length;
    if (current.length > 0 && count + size > perPage) {
      pages.push(current);
      current = [];
      count = 0;
    }
    current.push(group);
    count += size;
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

/** The general challenge runs on five rooms. */
const MAX_GROUP_COLUMNS = 5;

/** Never fewer columns than the largest shared queue, so it stays on one row. */
export function roomColumns(roomCount: number, portrait: boolean, largestGroup = 1): number {
  if (portrait) return Math.min(roomCount, roomCount <= 8 ? 2 : 3);
  const byCount = roomCount <= 3 ? roomCount : roomCount <= 6 ? 3 : roomCount <= 8 ? 4 : 5;
  return Math.max(1, byCount, Math.min(MAX_GROUP_COLUMNS, largestGroup));
}

/** Lines of rooms a row takes: a queue wider than the page wraps inside its own block. */
const linesOf = (row: RoomGroup[], columns: number) =>
  Math.max(...row.map((group) => Math.ceil(group.rooms.length / columns)));

/**
 * Splits the page into rows, in feed order: the fewest that fit, as even as possible. Each row then
 * fills the width, so no row ends in a hole.
 */
export function balancedRows(groups: RoomGroup[], columns: number): RoomGroup[][] {
  const best: { cost: number; rows: RoomGroup[][] }[] = [{ cost: 0, rows: [] }];
  for (let end = 1; end <= groups.length; end += 1) {
    let choice = { cost: Number.POSITIVE_INFINITY, rows: [] as RoomGroup[][] };
    let used = 0;
    for (let start = end - 1; start >= 0; start -= 1) {
      used += groups[start]?.rooms.length ?? 0;
      if (used > columns && start < end - 1) break;
      const before = best[start];
      if (!before) break;
      // An extra row always costs more than any unevenness inside the rows.
      const cost = before.cost + 1000 + Math.max(0, columns - used) ** 2;
      if (cost < choice.cost) choice = { cost, rows: [...before.rows, groups.slice(start, end)] };
    }
    best.push(choice);
  }
  return best[groups.length]?.rows ?? [];
}

/** Never true on first render. */
function useChangeFlash(value: string | number | null, ms = 2400): boolean {
  const previous = useRef(value);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    setFlash(true);
    const timer = window.setTimeout(() => setFlash(false), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return flash;
}

function Block({
  tone,
  changeKey,
  className,
  style,
  children,
}: {
  tone: TvTone;
  changeKey: string | number | null;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const flash = useChangeFlash(changeKey);
  return (
    <div
      style={style}
      className={cn(
        TV_TONE[tone],
        "relative min-w-0 transition-colors duration-(--tv-motion-update) ease-(--tv-ease-in-out)",
        className,
      )}
    >
      {children}
      {flash && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-(--brand-cream) motion-safe:animate-[tv-wash_var(--tv-motion-mark)_var(--tv-ease-in-out)_forwards]"
        />
      )}
    </div>
  );
}

const MIN_DOOR_NAMES = 2;
const MAX_DOOR_NAMES = 4;
/** Everything in a room but the names at its door, in em. */
const ROOM_CHROME_EM = 17;
const DOOR_NAME_EM = 3.25;

/** Everyone called to a door is named: a "+1" would leave a team that has to be there unaware. */
function doorNamesOn(page: RoomGroup[]): number {
  const called = page.flatMap((group) => group.rooms.map((room) => room.called.length));
  return Math.min(MAX_DOOR_NAMES, Math.max(MIN_DOOR_NAMES, ...called));
}

/**
 * H41: the wall tells teams when to come up, so the door leads. Who presents is already inside and
 * stays a detail next to the room name.
 */
function RoomCell({ room, names, t }: { room: RoomView; names: number; t: Translate }) {
  const { language } = useLocale();
  const paused = Boolean(room.state?.is_paused);
  const inside = room.active;
  const door = room.called;
  const nameOf = (entry: QueueEntry) => entry.repo_name ?? t("teamFallback");
  return (
    <div className={cn("flex min-h-0 min-w-0 flex-1 basis-0 flex-col", SEAM)}>
      <Block
        tone={paused ? "ink" : "cream"}
        changeKey={`${paused}-${inside?.id ?? ""}`}
        className="flex h-[3em] shrink-0 items-center justify-between gap-[1em] px-[1.1em]"
      >
        <h3 className="font-display min-w-0 text-[1.8em] font-bold">
          <MarqueeText text={resolveRoom(room.room, language).name} />
        </h3>
        {paused ? (
          <p className="shrink-0 text-[1.1em] font-bold tracking-[0.12em] uppercase">
            {t("paused")}
          </p>
        ) : (
          inside && (
            <p className="min-w-0 flex-1 text-right text-[1.1em] opacity-70">
              <MarqueeText text={nameOf(inside)} />
            </p>
          )
        )}
      </Block>
      <Block
        tone="cream"
        changeKey={door.map((entry) => entry.id).join(",")}
        className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden px-[1.1em] py-[0.5em]"
      >
        <p className="text-[1.1em] font-bold tracking-[0.12em] uppercase">{t("atTheDoor")}</p>
        {door.length > 0 ? (
          <ol className="font-display text-[2.7em] font-bold">
            {door.slice(0, names).map((entry) => (
              <li key={entry.id} className="leading-[1.2]">
                <MarqueeText text={nameOf(entry)} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="font-display text-[2.7em] leading-[1.2] font-bold opacity-50">
            {t("emptyLabel")}
          </p>
        )}
      </Block>
    </div>
  );
}

function GroupBlock({
  group,
  columns,
  doorNames,
  t,
}: {
  group: RoomGroup;
  columns: number;
  doorNames: number;
  t: Translate;
}) {
  const span = Math.min(group.rooms.length, columns);
  const lines = Array.from({ length: Math.ceil(group.rooms.length / span) }, (_, index) =>
    group.rooms.slice(index * span, (index + 1) * span),
  );
  const now = useNow(5_000);
  const next = nextToCall(group.rooms[0]?.next ?? [], now);
  const challenge = group.challenge;
  return (
    <article
      className={cn("flex min-h-0 min-w-0 flex-col bg-(--brand-ink) p-[0.4em]", SEAM)}
      style={{ gridColumn: `span ${span}` }}
    >
      {challenge && (
        <h2
          className={cn(
            TV_TONE.blue,
            "font-display shrink-0 px-[0.7em] py-[0.3em] text-[1.6em] leading-[1.15] font-bold",
          )}
        >
          <MarqueeText text={challenge.title} />
        </h2>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-[0.8em]">
        {lines.map((line) => (
          <div key={line[0]?.room.id} className="flex min-h-0 flex-1 gap-[0.8em]">
            {line.map((room) => (
              <RoomCell key={room.room.id} room={room} names={doorNames} t={t} />
            ))}
          </div>
        ))}
      </div>
      {challenge && (
        <Block tone="ink" changeKey={next?.id ?? null} className="shrink-0 px-[1.1em] py-[0.3em]">
          <p className="flex items-baseline gap-[0.7em]">
            <span className="shrink-0 text-[1.4em] font-semibold">{t("nextShort")}</span>
            <span className="font-display min-w-0 flex-1 text-[1.8em] leading-[1.2] font-bold">
              <MarqueeText text={next ? (next.repo_name ?? t("teamFallback")) : t("emptyLabel")} />
            </span>
          </p>
        </Block>
      )}
    </article>
  );
}

/** H41: with no judging under way, a room is its name and who sits in it. */
function IdleRoomCell({ room }: { room: RoomView }) {
  const { language } = useLocale();
  const { name, location } = resolveRoom(room.room, language);
  const enterprise = room.host?.enterprise_name;
  const challenges = room.host?.challenges ?? [];
  return (
    <article className={cn("flex min-h-0 min-w-0 flex-col bg-(--brand-ink) p-[0.4em]", SEAM)}>
      <div className={cn(TV_TONE.cream, "shrink-0 px-[1.1em] py-[0.5em]")}>
        <h2 className="font-display text-[2.7em] leading-[1.2] font-bold">
          <MarqueeText text={name} />
        </h2>
        {location && (
          <p className="text-[1.2em] opacity-70">
            <MarqueeText text={location} />
          </p>
        )}
      </div>
      <div
        className={cn(
          TV_TONE[enterprise || challenges.length > 0 ? "blue" : "cream"],
          "flex min-h-0 flex-1 flex-col justify-center overflow-hidden px-[1.1em] py-[0.5em]",
        )}
      >
        {enterprise && (
          <p className="font-display text-[2.2em] leading-[1.2] font-bold">
            <MarqueeText text={enterprise} />
          </p>
        )}
        {challenges.map((title) => (
          <p key={title} className="text-[1.4em] font-semibold">
            <MarqueeText text={title} />
          </p>
        ))}
      </div>
    </article>
  );
}

function PageMarks({ count, current }: { count: number; current: number }) {
  return (
    <div className="flex shrink-0 justify-end gap-[0.4em] bg-(--brand-ink) px-[1.1em] pt-0 pb-[0.6em]">
      {Array.from({ length: count }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional markers.
          key={index}
          className={cn(
            "size-[0.6em] transition-colors duration-(--tv-motion-update) ease-(--tv-ease-in-out)",
            index === current ? "bg-(--brand-red)" : "bg-(--brand-cream)/30",
          )}
        />
      ))}
    </div>
  );
}

/** H41: pages instead of shrinking cards below readable size. */
export function RoomsView({
  rooms,
  event,
  announcement,
}: {
  rooms: RoomView[];
  event: PublicEvent;
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const now = useNow(1000);
  // A team called ahead of the judging hours takes the wall: only live rooms then.
  const live = useMemo(() => rooms.filter((room) => !room.idle), [rooms]);
  const idle = live.length === 0;
  const groups = useMemo(
    () =>
      idle
        ? rooms.map((room) => ({ id: `room-${room.room.id}`, challenge: null, rooms: [room] }))
        : groupRoomsByQueue(live),
    [idle, live, rooms],
  );
  return (
    <TvScreen announcement={announcement}>
      {({ portrait }) => {
        const pages = paginateGroups(
          groups,
          portrait || announcement ? FEWER_ROOMS_PER_PAGE : ROOMS_PER_PAGE,
        );
        const pageIndex = pages.length > 1 ? Math.floor(now / PAGE_MS) % pages.length : 0;
        const page = pages[pageIndex] ?? [];
        const roomCount = page.reduce((sum, group) => sum + group.rooms.length, 0);
        const columns = roomColumns(
          roomCount,
          portrait,
          Math.max(...page.map((group) => group.rooms.length)),
        );
        const rows = balancedRows(page, columns);
        const lines = rows.reduce((sum, row) => sum + linesOf(row, columns), 0);
        const doorNames = doorNamesOn(page);
        const heightEm = ROOM_CHROME_EM + doorNames * DOOR_NAME_EM;
        return (
          <>
            <TvHeader eventName={event.name}>
              <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
            </TvHeader>
            {page.length === 0 ? (
              <div className="flex min-h-0 flex-1 flex-col p-[1.5em]">
                <TvEmpty text={t("judgingRoomsEmptyDesc")} />
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 bg-(--brand-cream) [container-type:size]">
                  {/* One size for the whole page, so blocks side by side stay level. */}
                  <div
                    className={cn("flex h-full flex-col p-[1em]", GROUP_SEAM)}
                    style={{
                      fontSize: `clamp(0.75em, min(${100 / columns / ROOM_WIDTH_EM}cqw, ${100 / lines / heightEm}cqh), 2.6em)`,
                    }}
                  >
                    {rows.map((row) => {
                      const rooms = row.reduce((sum, group) => sum + group.rooms.length, 0);
                      const tracks = Math.min(columns, rooms);
                      return (
                        <div
                          key={row[0]?.id}
                          className={cn("grid min-h-0 grid-rows-[minmax(0,1fr)]", GROUP_SEAM)}
                          style={{
                            flex: `${linesOf(row, columns)} 1 0`,
                            gridTemplateColumns: `repeat(${tracks}, minmax(0, 1fr))`,
                          }}
                        >
                          {row.map((group) =>
                            idle && group.rooms[0] ? (
                              <IdleRoomCell key={group.id} room={group.rooms[0]} />
                            ) : (
                              <GroupBlock
                                key={group.id}
                                group={group}
                                columns={columns}
                                doorNames={doorNames}
                                t={t}
                              />
                            ),
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                {pages.length > 1 && (
                  <>
                    <RotationProgress
                      slot={Math.floor(now / PAGE_MS)}
                      periodMs={PAGE_MS}
                      className="h-[0.35em] shrink-0 bg-(--brand-cream)/15"
                    />
                    <PageMarks count={pages.length} current={pageIndex} />
                  </>
                )}
              </>
            )}
          </>
        );
      }}
    </TvScreen>
  );
}
