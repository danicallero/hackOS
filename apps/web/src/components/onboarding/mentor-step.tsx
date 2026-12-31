"use client";

import { isListed, type MentorPart } from "@hackos/shared/guided-profile";
import { HandPalmIcon } from "@phosphor-icons/react/dist/csr/HandPalm";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useId } from "react";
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
import { Label } from "@/components/ui/label";
import { useGuidedProfile } from "@/hooks/use-guided-profile";
import { saveAvailability, saveHelperProfile } from "@/hooks/use-own-helper-profile";
import { api } from "@/lib/api";
import type { AvailabilityInterval, HelpTopic, MyHelperProfile } from "@/lib/help-desk";
import { type Translate, useLocale } from "@/lib/i18n";
import { saveMentorProfile } from "@/lib/mentor-profile";
import { attendsAsParticipant } from "@/lib/onboarding";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";

/** The help desk profile, and whether offering help would share the public one too. */
interface Stored extends MyHelperProfile {
  alsoShares: boolean;
  /** Whether that profile opens for anyone (H44, H48). */
  listed: boolean;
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
  return {
    ...helper,
    alsoShares: !helper.published && !profile.directoryVisible,
    listed: isListed(profile.preview),
  };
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

const OFFER_FIELDS = ["topics", "availability"] as const;

/** H61: what a mentor is asked, while the journey fills it in. */
export function useMentorProfile() {
  const profile = useGuidedProfile<Stored, Draft>({
    guide: "mentor_profile",
    read: readStored,
    isPublic: ({ published }) => published,
    audience: ({ published, alsoShares }) => [published, alsoShares],
    draftOf: ({ topics, availability }) => ({ topics, availability }),
    save: saveAnswers,
  });
  return {
    ...profile,
    changed: () => Object.keys(profile.changes(OFFER_FIELDS)).length > 0,
    keep: () => profile.keep(OFFER_FIELDS),
    /** The server shares the public profile with it (H61). */
    publish: async (now: Stored) => {
      const next = await saveAnswers(now, profile.changes(OFFER_FIELDS), true);
      await saveMentorProfile(true);
      profile.finish(next);
      for (const key of ["public-profile", "mentor-profile"]) expireServerStatePrefix(["me", key]);
      expireServerStatePrefix(["me", "guided-profile", "networking"]);
      expireServerStatePrefix(["directory"]);
    },
  };
}

type MentorProfile = ReturnType<typeof useMentorProfile>;

/** Someone who is not competing hears that helping is not judging. */
export const helpPoints = (participant: boolean, t: Translate) => [
  { id: "help", icon: HandPalmIcon, title: t("mentorWhy1Title"), body: t("mentorWhy1Body") },
  {
    id: "who",
    icon: UsersIcon,
    title: t(participant ? "mentorWhy2Title" : "mentorWhyNotJudgingTitle"),
  },
];

export function OfferFields({ mentor, disabled }: { mentor: MentorProfile; disabled: boolean }) {
  const { t } = useLocale();
  const { stored, draft, patch } = mentor;
  const topicsId = useId();
  if (!stored || !draft) return null;
  return (
    <>
      <JourneyCard className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor={topicsId}>{t("helpDeskCategory")}</Label>
          <p className="type-meta">{t("mentorTopicsLead")}</p>
        </div>
        <TopicsPicker
          id={topicsId}
          value={draft.topics}
          onChange={(topics) => patch({ topics })}
          disabled={disabled}
          allowAdd
        />
      </JourneyCard>
      <JourneyCard>
        <AvailabilityEditor
          profile={{
            availability: draft.availability,
            suggestedInterval: stored.suggestedInterval,
          }}
          onSave={async (availability) => patch({ availability })}
        />
      </JourneyCard>
    </>
  );
}

export function OfferPreview({ mentor }: { mentor: MentorProfile }) {
  const { t } = useLocale();
  const { draft } = mentor;
  if (!draft) return null;
  return (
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
  );
}

/** What offering help also publishes, said before the button that does it (H61). */
export function AlsoShares({ participant, listed }: { participant: boolean; listed: boolean }) {
  const { t } = useLocale();
  return (
    <>
      <p className="max-w-prose text-pretty">{t("mentorAlsoShares")}</p>
      <JourneyPoints points={factPoints({ participant, listed }, t)} />
      <h2 className="type-section-title">{t("mentorPreviewTitle")}</h2>
    </>
  );
}

/**
 * H61: nobody is offered as a mentor before the last page, and somebody who already is keeps
 * showing what they had until then.
 */
export function MentorStep({ guide, allowed, pending, decide }: GuidedStepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const part = guide.part as MentorPart;
  const mentor = useMentorProfile();
  const { stored } = mentor;
  const action = useGuideAction();
  useLeaveHandle({
    dirty: part === "offer" && mentor.changed(),
    draft: () => action.saved(mentor.keep),
  });

  if (!stored)
    return (
      <GuideLoading
        title={t(STEP_TITLES.mentor_profile)}
        error={mentor.error}
        onRetry={mentor.reload}
      />
    );

  const offering = stored.published;
  const participant = attendsAsParticipant(me);
  const state = {
    busy: pending || action.busy,
    error: action.error,
    moved: mentor.moved,
  };

  async function leaveAsItIs() {
    const now = await mentor.recheck();
    if (!now) return false;
    if (offering) await saveMentorProfile(true);
    mentor.finish();
    decide(offering ? "complete" : "decline");
  }

  async function publish() {
    const now = await mentor.recheck();
    if (!now) return false;
    await mentor.publish(now);
    decide("complete");
  }

  const later = allowed.includes("defer")
    ? () => void action.run(mentor.keep, () => decide("defer"))
    : undefined;

  if (part === "ask")
    return (
      <GuideAsk
        title={t(offering ? "mentorAskTitleOffering" : "mentorAskTitle")}
        points={<JourneyPoints points={helpPoints(participant, t)} />}
        answers={[
          {
            id: "yes",
            label: t(offering ? "guideReview" : "onboardingMentorYes"),
            effect: t(offering ? "guideReviewEffect" : "mentorYesEffect"),
            onChoose: guide.next,
          },
          {
            id: "no",
            label: t(offering ? "guideKeep" : "onboardingNotTechnical"),
            effect: t(offering ? "mentorKeepEffect" : "mentorDeclineEffect"),
            onChoose: () => void action.run(leaveAsItIs),
          },
        ]}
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
        {stored.alsoShares && <AlsoShares participant={participant} listed={stored.listed} />}
        <JourneyCard>
          <OfferPreview mentor={mentor} />
        </JourneyCard>
      </GuidePage>
    );

  return (
    <GuidePage
      {...page}
      title="mentorOfferTitle"
      primary={t("onboardingContinue")}
      onPrimary={() => void action.run(mentor.keep, guide.next)}
    >
      <OfferFields mentor={mentor} disabled={state.busy} />
    </GuidePage>
  );
}
