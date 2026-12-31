import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  type AttendanceKind,
  canOptOutOfMentoring,
  type OnboardingConfig,
  type OnboardingFacts,
  type OnboardingState,
  resolveOnboarding,
} from "@hackos/shared/onboarding";
import { pool, type Queryable } from "../../db/pool.js";
import { createAuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { readEventSettings } from "../../lib/event-info.js";
import { attendanceKind, hasAcceptedApplication } from "../access/attendance.js";
import { offeredRsvps } from "../rsvps/service.js";

function onboardingFacts({
  kind,
  eligible,
  pending,
  offeredRsvps,
  user,
  dietaryAnswered,
  directoryVisible,
  mentorPublished,
}: {
  kind: string | null;
  eligible: boolean;
  pending: unknown[];
  offeredRsvps: boolean;
  user:
    | {
        name: string | null;
        surname: string | null;
        notification_onboarded_at: Date | null;
      }
    | undefined;
  dietaryAnswered: boolean;
  directoryVisible: boolean | undefined;
  mentorPublished: boolean | undefined;
}): OnboardingFacts {
  return {
    attendanceKind: kind as AttendanceKind | null,
    mentorEligible: eligible,
    offeredRsvps,
    complete: {
      profile: Boolean(user?.name && user?.surname),
      dietary: dietaryAnswered,
      networking: Boolean(directoryVisible),
      mentor_profile: Boolean(mentorPublished),
      rsvp: pending.length === 0,
      notifications: Boolean(user?.notification_onboarded_at),
    },
  };
}

async function loadStepStates(db: Queryable, userId: number, eventKey: string) {
  const { rows } = await db.query<{
    step: OnboardingState["step"];
    status: OnboardingState["status"];
    deferred_until: Date | null;
    config_revision: number;
  }>(
    "SELECT step,status,NULLIF(deferred_until,'infinity') AS deferred_until,config_revision FROM onboarding_step_states WHERE user_id=$1 AND event_key=$2",
    [userId, eventKey],
  );
  return rows.map(
    (row): OnboardingState => ({
      step: row.step,
      status: row.status,
      deferredUntil: row.deferred_until?.toISOString() ?? null,
      configRevision: row.config_revision,
    }),
  );
}

/**
 * H9, H10: what an invitation form just asked is this edition's answer, so the journey does not ask
 * for it again. Data from an earlier edition stays undecided and is still read back.
 */
export async function recordInviteAnswers(
  db: Queryable,
  userId: number,
  steps: readonly ("profile" | "dietary")[],
): Promise<void> {
  await db.query(
    `INSERT INTO onboarding_step_states (user_id,event_key,step,status,config_revision)
     SELECT $1,e.event_key,answered.step,'completed',e.onboarding_revision
       FROM editions e CROSS JOIN unnest($2::text[]) AS answered(step)
      WHERE e.event_key=current_edition()
     ON CONFLICT (user_id,event_key,step) DO NOTHING`,
    [userId, steps],
  );
}

export async function readOnboarding(db: Queryable = pool, userId: number) {
  const event = await readEventSettings(db, "viewed");
  const kind = await attendanceKind(db, userId);
  const eligible = await userHasCapability(
    createAuthorizationContext(userId, db),
    CAPABILITIES.HELPDESK_OFFER,
  );
  const { rows: userRows } = await db.query<{
    name: string | null;
    surname: string | null;
    dietary_confirmed_at: Date | null;
    dietary_data_state: string;
    notification_onboarded_at: Date | null;
  }>(
    "SELECT name,surname,dietary_confirmed_at,dietary_data_state,notification_onboarded_at FROM users WHERE id=$1",
    [userId],
  );
  const user = userRows[0];
  // H7: after acceptance, recorded dietary data is final even without an explicit confirmation.
  const dietaryAnswered =
    Boolean(user?.dietary_confirmed_at) ||
    (user?.dietary_data_state === "present" && (await hasAcceptedApplication(db, userId)));
  const { rows: profileRows } = await db.query<{ directory_visible: boolean }>(
    "SELECT directory_visible FROM user_public_profiles WHERE user_id=$1",
    [userId],
  );
  const { rows: mentorRows } = await db.query<{ published: boolean }>(
    "SELECT published FROM mentor_profiles WHERE user_id=$1 AND event_key=$2",
    [userId, event.event_key],
  );
  // H59: same offers as the profile RSVP editor.
  const offered = await offeredRsvps(db, userId, kind, event.event_key, "en");
  const open = offered.filter((item) => !item.locked);
  const pending = open.filter((item) => !item.answered);
  const config: OnboardingConfig = event.onboarding_config;
  // H61: "not a technical profile" holds for later editions too.
  const { rowCount: optedOutBefore } = await db.query(
    `SELECT 1 FROM onboarding_step_states
      WHERE user_id=$1 AND step='mentor_profile' AND status='declined' AND event_key<>$2`,
    [userId, event.event_key],
  );
  const facts = onboardingFacts({
    kind,
    eligible:
      eligible && !(optedOutBefore && canOptOutOfMentoring(config, kind as AttendanceKind | null)),
    pending,
    offeredRsvps: open.length > 0,
    user,
    dietaryAnswered,
    directoryVisible: profileRows[0]?.directory_visible,
    mentorPublished: mentorRows[0]?.published,
  });
  const states = await loadStepStates(db, userId, event.event_key);
  return {
    eventKey: event.event_key,
    revision: event.onboarding_revision,
    steps: resolveOnboarding(config, event.onboarding_revision, states, facts),
    welcomeMessage: event.onboarding_config.welcome?.message ?? null,
    facts,
    pendingRsvps: pending.length > 0,
    pendingMealRsvps: pending.some((item) => item.isMeal),
  };
}
