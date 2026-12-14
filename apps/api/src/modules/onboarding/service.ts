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
import { currentEventKey } from "../event/context.js";
import { attendanceKind } from "../identity/attendance.js";
import { offeredRsvps } from "../rsvps/service.js";

function onboardingFacts({
  kind,
  eligible,
  pending,
  user,
  directoryVisible,
  mentorPublished,
}: {
  kind: string | null;
  eligible: boolean;
  pending: unknown[];
  user:
    | {
        name: string | null;
        surname: string | null;
        dietary_confirmed_at: Date | null;
        notification_onboarded_at: Date | null;
      }
    | undefined;
  directoryVisible: boolean | undefined;
  mentorPublished: boolean | undefined;
}): OnboardingFacts {
  return {
    attendanceKind: kind as AttendanceKind | null,
    mentorEligible: eligible,
    openRsvps: pending.length > 0,
    complete: {
      profile: Boolean(user?.name && user?.surname),
      dietary: Boolean(user?.dietary_confirmed_at),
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
    "SELECT step,status,deferred_until,config_revision FROM onboarding_step_states WHERE user_id=$1 AND event_key=$2",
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

export async function readOnboarding(db: Queryable = pool, userId: number) {
  const { rows: configs } = await db.query<{
    event_key: string;
    onboarding_revision: number;
    onboarding_config: OnboardingConfig;
  }>("SELECT event_key,onboarding_revision,onboarding_config FROM event_config WHERE id=1");
  // The viewed edition: `event_config` holds the current edition's live
  // settings, the step states below are per edition.
  const event = {
    onboarding_revision: 1,
    onboarding_config: {} as OnboardingConfig,
    ...configs[0],
    event_key: await currentEventKey(db),
  };
  const kind = await attendanceKind(db, userId);
  const eligible = await userHasCapability(
    createAuthorizationContext(userId, db),
    CAPABILITIES.HELPDESK_OFFER,
  );
  const { rows: userRows } = await db.query<{
    name: string | null;
    surname: string | null;
    dietary_confirmed_at: Date | null;
    notification_onboarded_at: Date | null;
  }>("SELECT name,surname,dietary_confirmed_at,notification_onboarded_at FROM users WHERE id=$1", [
    userId,
  ]);
  const { rows: profileRows } = await db.query<{ directory_visible: boolean }>(
    "SELECT directory_visible FROM user_public_profiles WHERE user_id=$1",
    [userId],
  );
  const { rows: mentorRows } = await db.query<{ published: boolean }>(
    "SELECT published FROM mentor_profiles WHERE user_id=$1 AND event_key=$2",
    [userId, event.event_key],
  );
  // H59: onboarding uses exactly the same offers as the profile RSVP editor.
  const offered = await offeredRsvps(db, userId, kind, event.event_key, "en");
  const pending = offered.filter((item) => !item.locked && !item.answered);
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
    user: userRows[0],
    directoryVisible: profileRows[0]?.directory_visible,
    mentorPublished: mentorRows[0]?.published,
  });
  const states = await loadStepStates(db, userId, event.event_key);
  return {
    eventKey: event.event_key,
    revision: event.onboarding_revision,
    steps: resolveOnboarding(config, event.onboarding_revision, states, facts),
    // The organizer's localized welcome text, for the welcome step only.
    welcomeMessage: event.onboarding_config.welcome?.message ?? null,
    facts,
    pendingMealRsvps: pending.some((item) => item.isMeal),
  };
}
