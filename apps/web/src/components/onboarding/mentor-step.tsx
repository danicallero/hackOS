"use client";

import type { MentorPart } from "@hackos/shared/guided-profile";
import { HandPalmIcon } from "@phosphor-icons/react/dist/csr/HandPalm";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { AvailabilityEditor } from "@/components/help-desk/availability-editor";
import { AvailabilityTimeline } from "@/components/help-desk/availability-timeline";
import { TopicsPicker } from "@/components/help-desk/shared";
import { JourneyCard, JourneyPoints } from "@/components/journey/journey-stage";
import {
  GuideAsk,
  type GuidedStepProps,
  GuideLoading,
  GuidePage,
  useGuideAction,
} from "@/components/onboarding/guide-page";
import { factPoints } from "@/components/onboarding/networking-step";
import { STEP_TITLES, useLeaveHandle } from "@/components/onboarding/onboarding-steps";
import type { PublicProfile } from "@/components/profile/public-profile-form";
import { useGuidedProfile } from "@/hooks/use-guided-profile";
import { saveAvailability, saveHelperProfile } from "@/hooks/use-own-helper-profile";
import { api } from "@/lib/api";
import type { AvailabilityInterval, HelpTopic, MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { saveMentorProfile } from "@/lib/mentor-profile";
import { attendsAsParticipant } from "@/lib/onboarding";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";

/** The help desk profile, and whether offering help would share the public one too. */
interface Stored extends MyHelperProfile {
  alsoShares: boolean;
}
interface Draft {
  topics: HelpTopic[];
  availability: AvailabilityInterval[];
}

/** H61: the server shares the public profile when a hidden help desk profile is published. */
async function readStored(signal?: AbortSignal): Promise<Stored> {
  const [helper, profile] = await Promise.all([
    api.get<MyHelperProfile>("/api/me/helper-profile", { signal }),
    api.get<PublicProfile>("/api/me/public-profile", { signal }),
  ]);
  return { ...helper, alsoShares: !helper.published && !profile.directoryVisible };
}

/** Hours first: publishing then shows them complete. */
async function saveAnswers(
  stored: Stored,
  { topics, availability }: Partial<Draft>,
  published = stored.published,
): Promise<Stored> {
  if (availability) await saveAvailability(availability);
  if (topics || published !== stored.published)
    await saveHelperProfile({
      published,
      topicIds: (topics ?? stored.topics).map((topic) => topic.id),
    });
  expireServerStatePrefix(["helpdesk"]);
  return readStored();
}

const FIELD = {
  ask: [],
  topics: ["topics"],
  hours: ["availability"],
  preview: [],
} as const satisfies Record<MentorPart, readonly (keyof Draft)[]>;

/**
 * H61: only what a mentor is asked. Nobody is offered as one before the last page, and somebody who
 * already is keeps showing what they had until then.
 */
export function MentorStep({ guide, allowed, status, pending, decide }: GuidedStepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const part = guide.part as MentorPart;
  const profile = useGuidedProfile<Stored, Draft>({
    guide: "mentor_profile",
    read: readStored,
    isPublic: ({ published }) => published,
    audience: ({ published, alsoShares }) => [published, alsoShares],
    draftOf: ({ topics, availability }) => ({ topics, availability }),
    save: saveAnswers,
  });
  const { stored, draft, patch } = profile;
  const action = useGuideAction();
  const fields: readonly (keyof Draft)[] = FIELD[part];
  const changed = Object.keys(profile.changes(fields)).length > 0;
  const keep = () => profile.keep(fields);
  useLeaveHandle({
    dirty: changed,
    draft: async () => {
      let saved = false;
      await action.run(keep, () => {
        saved = true;
      });
      return saved;
    },
  });

  if (!stored || !draft)
    return (
      <GuideLoading
        title={t(STEP_TITLES.mentor_profile)}
        error={profile.error}
        onRetry={profile.reload}
      />
    );

  const offering = stored.published;
  // H61: an accepted mentor has only the one answer. Somebody who said no once could say it.
  const canDecline = allowed.includes("decline") || status === "declined" || status === "skipped";
  const participant = attendsAsParticipant(me);
  const state = {
    busy: pending || action.busy,
    error: action.error,
    moved: profile.moved,
  };

  async function leaveAsItIs() {
    const now = await profile.recheck();
    if (!now) return false;
    if (offering) await saveMentorProfile(true);
    profile.finish();
    decide(offering ? "complete" : "decline");
  }

  async function publish() {
    const now = await profile.recheck();
    if (!now) return false;
    const next = await saveAnswers(now, profile.changes(["topics", "availability"]), true);
    await saveMentorProfile(true);
    profile.finish(next);
    for (const key of ["public-profile", "mentor-profile"]) expireServerStatePrefix(["me", key]);
    expireServerStatePrefix(["me", "guided-profile", "networking"]);
    expireServerStatePrefix(["directory"]);
    decide("complete");
  }

  const later = allowed.includes("defer")
    ? () => void action.run(keep, () => decide("defer"))
    : undefined;

  if (part === "ask")
    return (
      <GuideAsk
        title={t(offering ? "mentorAskTitleOffering" : "mentorAskTitle")}
        points={
          <JourneyPoints
            points={[
              {
                id: "help",
                icon: HandPalmIcon,
                title: t("mentorWhy1Title"),
                body: t("mentorWhy1Body"),
              },
              // Someone who is not competing hears that helping is not judging.
              {
                id: "who",
                icon: UsersIcon,
                title: t(participant ? "mentorWhy2Title" : "mentorWhyNotJudgingTitle"),
                body: t(participant ? "mentorWhy2Body" : "mentorWhyNotJudgingBody"),
              },
            ]}
          />
        }
        yes={{
          label: t(offering ? "guideReview" : "onboardingMentorYes"),
          effect: t(offering ? "guideReviewEffect" : "mentorYesEffect"),
        }}
        no={
          offering || canDecline
            ? {
                label: t(offering ? "guideKeep" : "onboardingNotTechnical"),
                effect: t(offering ? "mentorKeepEffect" : "mentorDeclineEffect"),
              }
            : undefined
        }
        onYes={guide.next}
        onNo={() => void action.run(leaveAsItIs)}
        later={later}
        state={state}
      />
    );

  const page = { guide, later, state };
  if (part === "preview")
    return (
      <GuidePage
        {...page}
        title={
          stored.alsoShares
            ? "mentorReadyTitle"
            : offering
              ? "mentorPreviewTitleOffering"
              : "mentorPreviewTitle"
        }
        primary={t(offering ? "saveChanges" : "mentorConfirm")}
        onPrimary={() => void action.run(publish)}
      >
        {/* First, so that all of it is read before the button however many hours there are. */}
        {stored.alsoShares && (
          <>
            <p className="max-w-prose text-pretty">{t("mentorAlsoShares")}</p>
            <JourneyPoints points={factPoints({ participant }, t)} />
            <h2 className="type-section-title">{t("mentorPreviewTitle")}</h2>
          </>
        )}
        <JourneyCard>
          <dl className="space-y-(--space-within-section)">
            <div className="space-y-1">
              <dt className="type-meta">{t("helpDeskCategory")}</dt>
              <dd className="wrap-anywhere">
                {draft.topics.map((topic) => topic.name).join(", ") || t("mentorAnyQuestion")}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="type-meta">{t("helpDeskSchedule")}</dt>
              <dd>
                {draft.availability.length > 0 ? (
                  <AvailabilityTimeline intervals={draft.availability} readOnly />
                ) : (
                  t("mentorNoHours")
                )}
              </dd>
            </div>
          </dl>
        </JourneyCard>
        <p className="max-w-prose text-muted-foreground text-pretty">{t("mentorPreviewMore")}</p>
      </GuidePage>
    );

  const topics = part === "topics";
  const empty = (topics ? draft.topics : draft.availability).length === 0;
  return (
    <GuidePage
      {...page}
      title={topics ? "mentorTopicsTitle" : "mentorHoursTitle"}
      lead={topics ? "mentorTopicsLead" : "mentorHoursLead"}
      primary={t(empty && !changed ? "skip" : "onboardingContinue")}
      onPrimary={() => void action.run(keep, guide.next)}
    >
      <JourneyCard>
        {topics ? (
          <TopicsPicker
            value={draft.topics}
            onChange={(next) => patch({ topics: next })}
            disabled={state.busy}
            allowAdd
          />
        ) : (
          <AvailabilityEditor
            guided
            profile={{
              availability: draft.availability,
              suggestedInterval: stored.suggestedInterval,
            }}
            onSave={async (availability) => patch({ availability })}
          />
        )}
      </JourneyCard>
    </GuidePage>
  );
}
