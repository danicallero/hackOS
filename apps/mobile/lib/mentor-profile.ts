import { apiFetch } from "./api";
import { apiMutation } from "./api-mutation";

interface MentorProfile {
  eligible: boolean;
  published: boolean;
}

const MENTOR_PROFILE_PATH = "/api/me/mentor-profile";

/** Turned on and off quickly, the last answer is the one that stays. */
let lastWrite: Promise<unknown> = Promise.resolve();

/**
 * H61: one switch covers the help desk profile and the mentor profile, and the onboarding step is
 * done only with the second. Someone accepted but not confirmed yet has only the first.
 */
export function publishMentorProfile(published: boolean): Promise<void> {
  const write = lastWrite.then(() => putMentorProfile(published));
  lastWrite = write.catch(() => {});
  return write;
}

async function putMentorProfile(published: boolean): Promise<void> {
  const stored = await apiFetch<MentorProfile>(MENTOR_PROFILE_PATH);
  if (!stored.eligible || stored.published === published) return;
  await apiMutation(MENTOR_PROFILE_PATH, { published }, "PUT");
}
