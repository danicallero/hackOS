import { pool } from "../../db/pool.js";
import { BadRequestError } from "../../lib/errors.js";
import {
  type HelperKind,
  type HelpTopic,
  KIND_SQL,
  LISTED_HELPER_WHERE,
  presentSql,
} from "./helpers.js";

/**
 * H67 coverage: how many published helpers are scheduled across the event
 * and which topics they cover, plus — for now only — scheduled versus
 * actually present (H24) helpers. Everyone counted is a listed helper
 * (published and eligible); mentors, sponsors and staff all count.
 */

const MAX_SLOTS = 500;

type ByKind = Record<HelperKind, number>;
const emptyByKind = (): ByKind => ({ mentor: 0, sponsor: 0, staff: 0 });

export interface CoverageReport {
  from: string;
  to: string;
  stepMinutes: number;
  totals: { publishedHelpers: number; byKind: ByKind };
  slots: {
    startsAt: string;
    endsAt: string;
    scheduled: number;
    byKind: ByKind;
    topics: { id: number; name: string; scheduled: number }[];
  }[];
  now: {
    at: string;
    scheduled: number;
    present: number;
    available: number;
    topics: { id: number; name: string; scheduled: number; available: number }[];
  };
  uncoveredTopics: HelpTopic[];
}

interface HelperRow {
  user_id: number;
  kind: HelperKind;
  present: boolean;
  topics: HelpTopic[];
  intervals: { s: string; e: string }[];
}

interface ParsedHelper {
  user_id: number;
  kind: HelperKind;
  present: boolean;
  topics: HelpTopic[];
  intervals: { s: number; e: number }[];
}

const byScheduledThenName = (
  a: { scheduled: number; name: string },
  b: { scheduled: number; name: string },
) => b.scheduled - a.scheduled || a.name.localeCompare(b.name);

// Default window: the event, else the span of every stated interval, else
// today. Defaults snap outward to step boundaries (UTC), so slots read
// 17:00-18:00 rather than starting at an arbitrary instant; an explicit
// `from`/`to` is kept as given.
function resolveWindow(
  opts: { from?: string; to?: string; stepMinutes: number },
  parsed: ParsedHelper[],
  meta: { event_starts_at?: Date | null; event_ends_at?: Date | null } | undefined,
  now: number,
): { from: number; to: number; stepMs: number; slotCount: number } {
  const allStarts = parsed.flatMap((h) => h.intervals.map((i) => i.s));
  const allEnds = parsed.flatMap((h) => h.intervals.map((i) => i.e));
  const defaultFrom =
    meta?.event_starts_at?.getTime() ?? (allStarts.length ? Math.min(...allStarts) : now);
  const defaultTo =
    meta?.event_ends_at?.getTime() ?? (allEnds.length ? Math.max(...allEnds) : undefined);
  const resolve = (stepMinutes: number) => {
    const stepMs = stepMinutes * 60_000;
    const floorStep = (t: number) => t - (((t % stepMs) + stepMs) % stepMs);
    const from = opts.from ? Date.parse(opts.from) : floorStep(defaultFrom);
    const to = opts.to
      ? Date.parse(opts.to)
      : floorStep((defaultTo ?? from + 24 * 3_600_000) + stepMs - 1);
    return { from, to, stepMs, slotCount: Math.ceil((to - from) / stepMs) };
  };
  let { from, to, stepMs, slotCount } = resolve(opts.stepMinutes);
  if (!(to > from)) throw new BadRequestError("`to` must be after `from`");
  if (slotCount > MAX_SLOTS && !opts.from && !opts.to) {
    const choices = [30, 60, 120].filter((step) => step > opts.stepMinutes);
    const effective = choices.find((step) => resolve(step).slotCount <= MAX_SLOTS);
    const fallback = Math.max(
      opts.stepMinutes + 1,
      Math.ceil(((defaultTo ?? defaultFrom + 24 * 3_600_000) - defaultFrom) / (499 * 60_000)),
    );
    ({ from, to, stepMs, slotCount } = resolve(effective ?? fallback));
  }
  if (slotCount > MAX_SLOTS) {
    throw new BadRequestError(`At most ${MAX_SLOTS} slots; use a larger step or a shorter range`);
  }
  return { from, to, stepMs, slotCount };
}

function buildSlot(parsed: ParsedHelper[], s: number, e: number): CoverageReport["slots"][number] {
  const byKind = emptyByKind();
  const topics = new Map<number, { id: number; name: string; scheduled: number }>();
  let scheduled = 0;
  for (const h of parsed) {
    if (!h.intervals.some((iv) => iv.s < e && iv.e > s)) continue;
    scheduled += 1;
    byKind[h.kind] += 1;
    for (const t of h.topics) {
      const entry = topics.get(t.id) ?? { ...t, scheduled: 0 };
      entry.scheduled += 1;
      topics.set(t.id, entry);
    }
  }
  return {
    startsAt: new Date(s).toISOString(),
    endsAt: new Date(e).toISOString(),
    scheduled,
    byKind,
    topics: [...topics.values()].sort(byScheduledThenName),
  };
}

function buildNowSnapshot(parsed: ParsedHelper[], now: number) {
  const topics = new Map<
    number,
    { id: number; name: string; scheduled: number; available: number }
  >();
  let scheduled = 0;
  let present = 0;
  for (const h of parsed) {
    const sched = h.intervals.some((iv) => iv.s <= now && iv.e > now);
    if (sched) scheduled += 1;
    if (h.present) present += 1;
    if (!sched && !h.present) continue;
    for (const t of h.topics) {
      const entry = topics.get(t.id) ?? { ...t, scheduled: 0, available: 0 };
      if (sched) entry.scheduled += 1;
      if (h.present) entry.available += 1;
      topics.set(t.id, entry);
    }
  }
  return { topics, scheduled, present };
}

export async function coverageReport(opts: {
  from?: string;
  to?: string;
  stepMinutes: number;
}): Promise<CoverageReport> {
  const { rows: helpers } = await pool.query<HelperRow>(
    `SELECT u.id AS user_id,
            ${KIND_SQL} AS kind,
            ${presentSql("u.id")} AS present,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name))
                        FROM helper_topics ht JOIN help_topics t ON t.id = ht.topic_id
                       WHERE ht.user_id = u.id AND ht.event_key = current_edition()), '[]'::jsonb) AS topics,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('s', ha.starts_at, 'e', ha.ends_at))
                        FROM helper_availability ha
                       WHERE ha.user_id = u.id AND ha.event_key = current_edition()), '[]'::jsonb) AS intervals
       FROM helper_profiles hp
       JOIN users u ON u.id = hp.user_id
      WHERE hp.event_key = current_edition() AND ${LISTED_HELPER_WHERE}`,
  );
  const { rows: meta } = await pool.query<{
    now: Date;
    event_starts_at: Date | null;
    event_ends_at: Date | null;
  }>(
    `SELECT now() AS now, ec.event_starts_at, ec.event_ends_at
       FROM (SELECT 1) one LEFT JOIN event_config ec ON true
      ORDER BY ec.id LIMIT 1`,
  );
  const now = (meta[0] as { now: Date }).now.getTime();
  const parsed: ParsedHelper[] = helpers.map((h) => ({
    ...h,
    topics: h.topics.map((t) => ({ id: Number(t.id), name: t.name })),
    intervals: h.intervals.map((i) => ({ s: Date.parse(i.s), e: Date.parse(i.e) })),
  }));

  const { from, to, stepMs, slotCount } = resolveWindow(opts, parsed, meta[0], now);

  const totals = { publishedHelpers: parsed.length, byKind: emptyByKind() };
  for (const h of parsed) totals.byKind[h.kind] += 1;

  const slots: CoverageReport["slots"] = [];
  for (let i = 0; i < slotCount; i++) {
    const s = from + i * stepMs;
    slots.push(buildSlot(parsed, s, Math.min(s + stepMs, to)));
  }

  const nowSnapshot = buildNowSnapshot(parsed, now);

  // Topics that open requests ask for but no available helper covers now.
  const { rows: uncovered } = await pool.query<{ id: number; name: string }>(
    `SELECT DISTINCT t.id, t.name
       FROM help_requests hr
       JOIN help_request_topics rt ON rt.request_id = hr.id
       JOIN help_topics t ON t.id = rt.topic_id
      WHERE hr.status = 'open' AND hr.event_key = current_edition()
      ORDER BY t.name, t.id`,
  );
  const covered = new Set(
    [...nowSnapshot.topics.values()].filter((t) => t.available > 0).map((t) => t.id),
  );

  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    stepMinutes: stepMs / 60_000,
    totals,
    slots,
    now: {
      at: new Date(now).toISOString(),
      scheduled: nowSnapshot.scheduled,
      present: nowSnapshot.present,
      available: nowSnapshot.present,
      topics: [...nowSnapshot.topics.values()].sort(byScheduledThenName),
    },
    uncoveredTopics: uncovered
      .map((t) => ({ id: Number(t.id), name: t.name }))
      .filter((t) => !covered.has(t.id)),
  };
}
