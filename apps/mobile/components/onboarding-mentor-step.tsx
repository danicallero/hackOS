import { isListed, MENTOR_PARTS } from "@hackos/shared/guided-profile";
import { useCallback, useState } from "react";
import { AvailabilityEditor } from "@/components/help-desk/availability-editor";
import { AvailabilityOverview } from "@/components/help-desk/availability-timeline";
import { TopicField } from "@/components/help-desk/primitives";
import { Section, Separator } from "@/components/native-ui";
import {
  ChoiceCard,
  Dock,
  Failure,
  GuidePage,
  Lead,
  type Point,
  PointList,
  StepLoading,
  useDecide,
  useGuide,
  Why,
} from "@/components/onboarding-frame";
import { factPoints } from "@/components/onboarding-share-step";
import { SectionTitle } from "@/components/page-section";
import { DetailRow, PROFILE_ROW_INSET } from "@/components/profile-parts";
import { apiFetch } from "@/lib/api";
import { apiMutation } from "@/lib/api-mutation";
import type { DirectoryEntry } from "@/lib/directory";
import type { AvailabilityInterval, HelpTopic, MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { publishMentorProfile } from "@/lib/mentor-profile";
import { fetchNetworkingProfile } from "@/lib/networking-profile";
import { attendsAsParticipant } from "@/lib/onboarding-journey";
import { useGuidedProfile } from "@/lib/use-guided-profile";

/** The help desk profile, and whether offering help would share the public one too. */
interface Stored extends MyHelperProfile<DirectoryEntry> {
  alsoShares: boolean;
  /** Whether that profile opens for anyone (H44, H48). */
  listed: boolean;
}
interface Draft {
  topics: HelpTopic[];
  availability: AvailabilityInterval[];
}

/** H61: the server shares the public profile when a hidden help desk profile is published. */
async function readStored(): Promise<Stored> {
  const [helper, networking] = await Promise.all([
    apiFetch<MyHelperProfile<DirectoryEntry>>("/api/me/helper-profile"),
    fetchNetworkingProfile(),
  ]);
  return {
    ...helper,
    alsoShares: !helper.published && !networking.directoryVisible,
    listed: isListed(networking.preview),
  };
}

const isOffering = (stored: Stored) => stored.published;

const draftOf = ({ topics, availability }: Stored): Draft => ({ topics, availability });

/** Hours first: publishing then shows them complete. */
async function saveAnswers(
  stored: Stored,
  { topics, availability }: Partial<Draft>,
  published = stored.published,
): Promise<Stored> {
  if (availability && JSON.stringify(availability) !== JSON.stringify(stored.availability)) {
    await apiMutation("/api/me/helper-profile/availability", { intervals: availability }, "PUT");
  }
  if (topics || published !== stored.published) {
    await apiMutation(
      "/api/me/helper-profile",
      { published, topicIds: (topics ?? stored.topics).map((topic) => topic.id) },
      "PUT",
    );
  }
  return readStored();
}

/** H61: what a mentor is asked, while the journey fills it in. */
export function useMentorProfile() {
  const profile = useGuidedProfile<Stored, Draft>({
    read: readStored,
    isPublic: isOffering,
    audience: ({ published, alsoShares }) => [published, alsoShares],
    draftOf,
    save: saveAnswers,
  });
  return {
    ...profile,
    keep: () => profile.keep(["topics", "availability"]),
    /** The server shares the public profile with it (H61). */
    publish: async (now: Stored) => {
      await saveAnswers(now, profile.draft ?? {}, true);
      await publishMentorProfile(true);
    },
  };
}

type MentorProfile = ReturnType<typeof useMentorProfile>;

/** Someone who is not competing hears that helping is not judging. */
export const helpPoints = (participant: boolean): Point[] => [
  { icon: "hand.raised", title: "mentorWhy1Title", body: "mentorWhy1Body" },
  { icon: "person.2", title: participant ? "mentorWhy2Title" : "mentorWhyNotJudgingTitle" },
];

export function OfferFields({ mentor }: { mentor: MentorProfile }) {
  const { t } = useLocale();
  const { stored, draft, patch } = mentor;
  // The picker reports from an effect, so this stays the same function.
  // biome-ignore lint/correctness/useExhaustiveDependencies: patch only sets state.
  const changeTopics = useCallback((topics: HelpTopic[]) => patch({ topics }), []);
  if (!stored || !draft) return null;
  return (
    <>
      <Section title={t("helpCategories")} footer={t("mentorTopicsLead")}>
        <TopicField selected={draft.topics} onChange={changeTopics} maximum={20} allowAdd />
      </Section>
      <Section title={t("helpSchedule")} footer={t("mentorHoursLead")}>
        <AvailabilityEditor
          intervals={draft.availability}
          window={stored.suggestedInterval}
          onChange={(availability) => patch({ availability })}
        />
      </Section>
    </>
  );
}

export function OfferPreview({ mentor }: { mentor: MentorProfile }) {
  const { t } = useLocale();
  const { draft } = mentor;
  if (!draft) return null;
  return (
    <Section>
      <DetailRow
        icon="wrench.and.screwdriver"
        label={t("helpCategories")}
        value={draft.topics.map((topic) => topic.name).join(", ") || t("mentorAnyQuestion")}
      />
      <Separator inset={PROFILE_ROW_INSET} />
      {draft.availability.length > 0 ? (
        <AvailabilityOverview intervals={draft.availability} />
      ) : (
        <DetailRow icon="calendar" label={t("helpSchedule")} value={t("mentorNoHours")} />
      )}
    </Section>
  );
}

/**
 * H61: nobody is offered as a mentor before the last page, and somebody who already is keeps
 * showing what they had until then.
 */
export function MentorStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const decide = useDecide("mentor_profile", onDone);
  const guide = useGuide("mentor_profile", MENTOR_PARTS);
  const mentor = useMentorProfile();
  const [choice, setChoice] = useState<"guide" | "leave" | null>(null);
  const { stored } = mentor;
  const { part } = guide;
  if (!stored || !part) {
    return (
      <StepLoading
        error={mentor.error}
        onRetry={() => void mentor.retry()}
        later={mentor.error ? decide.exit : undefined}
      />
    );
  }
  const offering = mentor.isPublic;

  async function leaveAsItIs() {
    if (!(await mentor.recheck())) {
      setChoice(null);
      return false;
    }
    if (offering) await publishMentorProfile(true);
    await decide.record(offering ? "complete" : "decline");
    guide.forget();
  }

  async function publish() {
    const now = await mentor.recheck();
    if (!now) return false;
    await mentor.publish(now);
    await decide.record("complete");
    guide.forget();
  }

  if (part === "ask") {
    return (
      <Why
        key={part}
        title={t(offering ? "mentorAskTitleOffering" : "mentorAskTitle")}
        points={helpPoints(attendsAsParticipant(me))}
        choices={
          <>
            <ChoiceCard
              label={t(offering ? "guideReview" : "onboardingMentorYes")}
              consequence={t(offering ? "guideReviewEffect" : "mentorYesEffect")}
              selected={choice === "guide"}
              disabled={decide.busy}
              onPress={() => setChoice("guide")}
            />
            <ChoiceCard
              label={t(offering ? "guideKeep" : "onboardingNotTechnical")}
              consequence={t(offering ? "mentorKeepEffect" : "mentorDeclineEffect")}
              selected={choice === "leave"}
              disabled={decide.busy}
              onPress={() => setChoice("leave")}
            />
          </>
        }
        actions={
          <Dock
            primary={{
              label: t("onboardingContinue"),
              busy: decide.busy,
              disabled: choice === null,
              onPress: () => (choice === "guide" ? guide.next() : void decide.run(leaveAsItIs)),
            }}
            later={decide.exit}
          >
            <Failure error={decide.error} />
          </Dock>
        }
      />
    );
  }

  const page = { guide, error: decide.error, later: decide.exitAfter(mentor.keep) };
  if (part === "preview") {
    return (
      <GuidePage
        key={part}
        {...page}
        title={
          stored.alsoShares
            ? "mentorReadyTitle"
            : offering
              ? "mentorPreviewTitleOffering"
              : "mentorPreviewTitle"
        }
        primary={{
          label: t(offering ? "saveChanges" : "mentorConfirm"),
          busy: decide.busy,
          onPress: () => void decide.run(publish),
        }}
      >
        {stored.alsoShares ? <AlsoShares listed={stored.listed} /> : null}
        <OfferPreview mentor={mentor} />
      </GuidePage>
    );
  }

  return (
    <GuidePage
      key={part}
      {...page}
      title="mentorOfferTitle"
      primary={{
        label: t("onboardingContinue"),
        busy: decide.busy,
        onPress: () => void decide.run(mentor.keep, guide.next),
      }}
    >
      <OfferFields mentor={mentor} />
    </GuidePage>
  );
}

/**
 * H61: said only because the server shares both together. First on the page, so that all of it is
 * read before the button however many hours there are.
 */
export function AlsoShares({ listed }: { listed: boolean }) {
  const { t } = useLocale();
  const { me } = useMeContext();
  return (
    <>
      <Lead text="mentorAlsoShares" />
      <PointList points={factPoints({ participant: attendsAsParticipant(me), listed })} />
      <SectionTitle>{t("mentorPreviewTitle")}</SectionTitle>
    </>
  );
}
