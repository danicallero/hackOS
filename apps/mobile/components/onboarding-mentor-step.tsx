import { useCallback, useContext, useState } from "react";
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
  PageContext,
  PointList,
  StepLoading,
  useDecide,
  useGuide,
  Why,
} from "@/components/onboarding-frame";
import { shareFacts } from "@/components/onboarding-share-step";
import { SectionTitle } from "@/components/page-section";
import { DetailRow, PROFILE_ROW_INSET } from "@/components/profile-parts";
import { apiFetch } from "@/lib/api";
import { apiMutation } from "@/lib/api-mutation";
import type { DirectoryEntry } from "@/lib/directory";
import {
  type AvailabilityInterval,
  type HelpTopic,
  type MyHelperProfile,
  overviewDays,
} from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { publishMentorProfile } from "@/lib/mentor-profile";
import { fetchNetworkingProfile } from "@/lib/networking-profile";
import { attendsAsParticipant } from "@/lib/onboarding-journey";
import { useGuidedProfile } from "@/lib/use-guided-profile";

const PARTS = ["ask", "topics", "hours", "preview"] as const;
const LAST = PARTS.length - 1;

/** The help desk profile, and whether offering help would share the public one too. */
interface Stored extends MyHelperProfile<DirectoryEntry> {
  alsoShares: boolean;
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
  return { ...helper, alsoShares: !helper.published && !networking.directoryVisible };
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

/**
 * H61: only what a mentor is asked. Nobody is offered as one before the last page, and somebody who
 * already is keeps showing what they had until then.
 */
export function MentorStep({ onDone }: { onDone: () => void }) {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const decide = useDecide("mentor_profile", onDone);
  const optOut = useContext(PageContext)?.mentorOptOut;
  const guide = useGuide("mentor_profile", PARTS);
  const profile = useGuidedProfile<Stored, Draft>({
    read: readStored,
    isPublic: isOffering,
    draftOf,
    save: saveAnswers,
  });
  // H61: an accepted mentor has only the one answer, already chosen.
  const [choice, setChoice] = useState<"guide" | "leave" | null>(optOut ? null : "guide");
  const { patch } = profile;
  // The picker reports from an effect, so this stays the same function.
  // biome-ignore lint/correctness/useExhaustiveDependencies: patch only sets state.
  const changeTopics = useCallback((topics: HelpTopic[]) => patch({ topics }), []);
  const { stored, draft } = profile;
  const { part } = guide;
  if (!stored || !draft || !part) {
    return (
      <StepLoading
        error={profile.error}
        onRetry={() => void profile.retry()}
        later={profile.error ? decide.exit : undefined}
      />
    );
  }
  const offering = profile.isPublic;

  async function leaveAsItIs() {
    if (!(await profile.recheck())) {
      setChoice(null);
      return false;
    }
    if (offering) await publishMentorProfile(true);
    await decide.record(offering ? "complete" : "decline");
    guide.forget();
  }

  async function publish() {
    const now = await profile.recheck();
    // The person has not read yet that the profile is shared too.
    if (!now || !draft || now.alsoShares !== stored?.alsoShares) return false;
    await saveAnswers(now, draft, true);
    await publishMentorProfile(true);
    await decide.record("complete");
    guide.forget();
  }

  if (part === "ask") {
    // Someone who is not competing hears that helping is not judging.
    const second = attendsAsParticipant(me)
      ? ({ title: "mentorWhy2Title", body: "mentorWhy2Body" } as const)
      : ({ title: "mentorWhyNotJudgingTitle", body: "mentorWhyNotJudgingBody" } as const);
    return (
      <Why
        key={part}
        title={t(offering ? "mentorAskTitleOffering" : "mentorAskTitle")}
        points={[
          { icon: "hand.raised", title: "mentorWhy1Title", body: "mentorWhy1Body" },
          { icon: "person.2", ...second },
        ]}
        choices={
          <>
            <ChoiceCard
              label={t(offering ? "guideReview" : "onboardingMentorYes")}
              consequence={t(offering ? "guideReviewEffect" : "mentorYesEffect")}
              selected={choice === "guide"}
              disabled={decide.busy}
              onPress={() => setChoice("guide")}
            />
            {offering || optOut ? (
              <ChoiceCard
                label={t(offering ? "guideKeep" : "onboardingNotTechnical")}
                consequence={t(offering ? "mentorKeepEffect" : "mentorDeclineEffect")}
                selected={choice === "leave"}
                disabled={decide.busy}
                onPress={() => setChoice("leave")}
              />
            ) : null}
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

  const field = part === "topics" ? "topics" : part === "hours" ? "availability" : null;
  const keep = () => profile.keep(field ? [field] : []);
  const page = { guide, last: LAST, error: decide.error, later: decide.exitAfter(keep) };

  if (!field) {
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
        {stored.alsoShares ? <AlsoShares /> : null}
        <Section>
          <DetailRow
            icon="wrench.and.screwdriver"
            label={t("helpCategories")}
            value={draft.topics.map((topic) => topic.name).join(", ") || t("mentorAnyQuestion")}
          />
          <Separator inset={PROFILE_ROW_INSET} />
          {draft.availability.length > 0 ? (
            <AvailabilityOverview
              days={overviewDays(draft.availability, language)}
              intervals={draft.availability}
              language={language}
            />
          ) : (
            <DetailRow icon="calendar" label={t("helpSchedule")} value={t("mentorNoHours")} />
          )}
        </Section>
        <Lead text="mentorPreviewMore" />
      </GuidePage>
    );
  }

  const question = {
    ...page,
    primary: {
      label: t(
        draft[field].length === 0 && !profile.changed(field) ? "skip" : "onboardingContinue",
      ),
      busy: decide.busy,
      onPress: () => void decide.run(keep, guide.next),
    },
  };
  return field === "topics" ? (
    <GuidePage key={part} {...question} title="mentorTopicsTitle" lead="mentorTopicsLead">
      <Section>
        <TopicField selected={draft.topics} onChange={changeTopics} maximum={20} allowAdd />
      </Section>
    </GuidePage>
  ) : (
    <GuidePage key={part} {...question} title="mentorHoursTitle" lead="mentorHoursLead">
      <Section>
        <AvailabilityEditor
          intervals={draft.availability}
          window={stored.suggestedInterval}
          onSave={async (availability) => {
            patch({ availability });
            return true;
          }}
        />
      </Section>
    </GuidePage>
  );
}

/**
 * H61: said only because the server shares both together. First on the page, so that all of it is
 * read before the button however many hours there are.
 */
function AlsoShares() {
  const { t } = useLocale();
  const { me } = useMeContext();
  return (
    <>
      <Lead text="mentorAlsoShares" />
      <PointList points={shareFacts({ participant: attendsAsParticipant(me) })} />
      <SectionTitle>{t("mentorPreviewTitle")}</SectionTitle>
    </>
  );
}
