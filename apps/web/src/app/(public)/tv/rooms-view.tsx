"use client";

import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicAnnouncement, PublicEvent } from "@/components/public/public-types";
import { useNow } from "@/hooks/use-now";
import { type Translate, useLocale } from "@/lib/i18n";
import type { RoomView } from "@/lib/queue";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { cn } from "@/lib/utils";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { CountdownHeader } from "./live-screen";
import { MarqueeText } from "./marquee-text";
import { RotationProgress } from "./rotation-progress";
import { TV_TONE, type TvTone } from "./tv-blocks";
import { TvEmpty, TvHeader, TvScreen } from "./tv-screen";

/** A page holds at most this many rooms: past it, cards would drop under a readable size. */
export const ROOMS_PER_PAGE = 15;
const PAGE_MS = 15_000;
/** The ink behind the grid shows through a 0.14em gap, so every boundary is drawn once. */
const SEAM = "gap-[0.3em]";
/** Between queues the seam is heavier, so a shared queue reads as one block. */
const GROUP_SEAM = "gap-x-[0.8em] gap-y-[1.4em]";
/** Rooms of one queue use the same column gap as queues, so columns line up across rows. */
const ROOM_SEAM = "gap-x-[0.8em] gap-y-[0.3em]";

export interface RoomGroup {
  id: string;
  challenge: RoomView["challenge"];
  rooms: RoomView[];
}

/** Rooms working the same queue collapse into one group; a room with no queue
 * is its own single-room group. The key is the queue group, not the challenge:
 * rooms serving a shared queue are one block even though several challenges
 * feed it (H46). */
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

/** Pages of whole groups: a shared queue is never split across two pages. */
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

/** The widest shared queue a row is sized for: the general challenge runs on five rooms. */
const MAX_GROUP_COLUMNS = 5;

/**
 * Outer columns by rooms on the page, fixed so the card size is predictable at
 * 1080p, and never fewer than the rooms of the largest shared queue, so that
 * queue stays one row instead of wrapping.
 */
export function roomColumns(roomCount: number, portrait: boolean, largestGroup = 1): number {
  const byCount = portrait
    ? roomCount <= 6
      ? 2
      : 3
    : roomCount <= 3
      ? Math.max(1, roomCount)
      : roomCount <= 6
        ? 3
        : roomCount <= 12
          ? 4
          : 5;
  return portrait ? byCount : Math.max(byCount, Math.min(MAX_GROUP_COLUMNS, largestGroup));
}

/** True for `ms` after `value` changes (never on first render): drives the wash on a changed block. */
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

/** A flat block that washes in cream when its content just changed. */
function Block({
  tone,
  changeKey,
  className,
  children,
}: {
  tone: TvTone;
  changeKey: string | number | null;
  className?: string;
  children: React.ReactNode;
}) {
  const flash = useChangeFlash(changeKey);
  return (
    <div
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
          className="pointer-events-none absolute inset-0 bg-(--brand-cream) motion-safe:animate-[tv-wash_2400ms_cubic-bezier(0.65,0,0.35,1)_forwards]"
        />
      )}
    </div>
  );
}

/** Teams on the door list at once; more are summarised as "+n" so the block keeps its height. */
const DOOR_NAMES = 5;

/**
 * One room, in the order a team walks up to it: the room's name with the team
 * inside beside it, then who must be at the door (yellow, the point of the wall).
 */
function RoomCell({ room, compact, t }: { room: RoomView; compact: boolean; t: Translate }) {
  const paused = Boolean(room.state?.is_paused);
  const inside = room.active;
  const door = room.called;
  const names = door.slice(0, compact ? 2 : DOOR_NAMES);
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-[0.3em]">
      <Block
        tone={paused ? "ink" : "cream"}
        changeKey={`${paused}-${inside?.id ?? ""}`}
        className={cn(
          "flex shrink-0 gap-[0.8em] px-[1.1em]",
          compact ? "items-baseline py-[0.6em]" : "items-baseline py-[0.9em]",
        )}
      >
        <h3
          className={cn(
            "font-display shrink-0 font-bold",
            compact ? "text-[1.5em]" : "text-[2.6em]",
          )}
        >
          {room.room.name}
        </h3>
        {paused ? (
          <p className="ml-auto text-[1.1em] font-bold tracking-[0.12em] uppercase">
            {t("paused")}
          </p>
        ) : (
          inside && (
            <p
              className={cn(
                "font-display min-w-0 flex-1 text-right leading-[1.15] font-bold opacity-80",
                compact ? "text-[1.25em]" : "text-[2em]",
              )}
            >
              <MarqueeText text={inside.repo_name ?? t("teamFallback")} />
            </p>
          )
        )}
      </Block>
      <Block
        tone={door.length > 0 ? "yellow" : "cream"}
        changeKey={door.map((entry) => entry.id).join(",")}
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-[0.3em] overflow-hidden px-[1.1em] pt-[0.9em] pb-[0.8em]",
          compact ? "justify-start" : "justify-center",
        )}
      >
        <p className="text-[1.1em] font-bold tracking-[0.12em] uppercase">{t("atTheDoor")}</p>
        {door.length > 0 ? (
          <ol className={cn("font-display font-bold", compact ? "text-[2em]" : "text-[4.2em]")}>
            {names.map((entry) => (
              <li key={entry.id} className="leading-[1.2]">
                <MarqueeText text={entry.repo_name ?? t("teamFallback")} />
              </li>
            ))}
            {door.length > names.length && <li>+{door.length - names.length}</li>}
          </ol>
        ) : (
          <p
            className={cn(
              "font-display font-bold opacity-60",
              compact ? "text-[1.6em]" : "text-[3.2em]",
            )}
          >
            {t("emptyLabel")}
          </p>
        )}
      </Block>
    </div>
  );
}

/**
 * One queue: its challenge once across the top, its rooms side by side, the
 * shared "next in queue" once across the bottom. A single room is the same
 * block with one cell, so multi-room and single-room challenges read alike.
 */
function GroupBlock({
  group,
  columns,
  compact,
  t,
}: {
  group: RoomGroup;
  columns: number;
  compact: boolean;
  t: Translate;
}) {
  const span = Math.min(group.rooms.length, columns);
  const rows = Math.ceil(group.rooms.length / span);
  const next = group.rooms[0]?.next ?? [];
  const challenge = group.challenge;
  return (
    <article
      className={cn("flex min-h-0 min-w-0 flex-col bg-(--brand-ink)", SEAM)}
      style={{ gridColumn: `span ${span}`, gridRow: `span ${rows}` }}
    >
      {challenge && (
        <div className={cn(TV_TONE.blue, "shrink-0 px-[1.1em] py-[0.6em]")}>
          <h2
            className={cn(
              "font-display leading-[1.15] font-bold",
              compact ? "text-[1.5em]" : "text-[2em]",
            )}
          >
            <MarqueeText text={challenge.title} />
          </h2>
        </div>
      )}
      <div
        className={cn("grid min-h-0 flex-1", ROOM_SEAM)}
        style={{
          gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))`,
          gridAutoRows: "minmax(0, 1fr)",
        }}
      >
        {group.rooms.map((room) => (
          <RoomCell key={room.room.id} room={room} compact={compact} t={t} />
        ))}
      </div>
      {challenge && (
        <Block
          tone="ink"
          changeKey={next[0]?.id ?? null}
          className="flex shrink-0 px-[1.1em] pt-[0.5em] pb-[0.2em]"
        >
          <p
            className={cn(
              "flex min-w-0 flex-1 items-baseline gap-[0.5em]",
              compact ? "text-[1.4em]" : "text-[1.75em]",
            )}
          >
            <span className="shrink-0 font-semibold">{t("nextShort")}:</span>
            <span className="font-display min-w-0 flex-1 font-bold">
              <MarqueeText text={next[0]?.repo_name ?? t("emptyLabel")} />
            </span>
            {next.length > 1 && (
              <span className="shrink-0 text-[0.8em] tabular-nums opacity-80">
                {compact ? `+${next.length - 1}` : t("waitingCountSuffix", { count: next.length })}
              </span>
            )}
          </p>
        </Block>
      )}
    </article>
  );
}

/** Page markers: one square per page, the current one red. */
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

/**
 * The judging rooms wall (H41): a fixed grid by room count, whole queues kept
 * together, and pages instead of shrinking when there are more rooms than
 * a readable card allows.
 */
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
  const pages = useMemo(() => paginateGroups(groupRoomsByQueue(rooms)), [rooms]);
  const pageIndex = pages.length > 1 ? Math.floor(now / PAGE_MS) % pages.length : 0;
  const page = pages[pageIndex] ?? [];
  const roomCount = page.reduce((sum, group) => sum + group.rooms.length, 0);
  return (
    <TvScreen>
      {({ portrait }) => {
        const columns = roomColumns(
          roomCount,
          portrait,
          Math.max(...page.map((group) => group.rooms.length)),
        );
        return (
          <>
            <TvHeader title={t("judgingRoomsTitle")} icon={UsersIcon} eventName={event.name}>
              <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
            </TvHeader>
            {page.length === 0 ? (
              <div className="flex min-h-0 flex-1 flex-col p-[1.5em]">
                {announcement && <EmbeddedAnnouncement announcement={announcement} compact />}
                <TvEmpty text={t("judgingRoomsEmptyDesc")} />
              </div>
            ) : (
              <>
                <div
                  className={cn("grid min-h-0 flex-1 bg-(--brand-ink) pb-[0.8em]", GROUP_SEAM)}
                  style={{
                    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                    gridAutoRows: "minmax(0, 1fr)",
                    gridAutoFlow: "dense",
                  }}
                >
                  {page.map((group) => (
                    <GroupBlock
                      key={group.id}
                      group={group}
                      columns={columns}
                      compact={roomCount > 6}
                      t={t}
                    />
                  ))}
                </div>
                {pages.length > 1 && (
                  <>
                    <RotationProgress
                      slot={Math.floor(now / PAGE_MS)}
                      now={now}
                      periodMs={PAGE_MS}
                      className="h-[0.35em] shrink-0 bg-(--brand-cream)/15"
                    />
                    <PageMarks count={pages.length} current={pageIndex} />
                  </>
                )}
                {announcement && (
                  <div className="shrink-0">
                    <EmbeddedAnnouncement announcement={announcement} compact />
                  </div>
                )}
              </>
            )}
          </>
        );
      }}
    </TvScreen>
  );
}
