"use client";

import { type BothPart, isListed, type SharePart } from "@hackos/shared/guided-profile";
import { JourneyPoints } from "@/components/journey/journey-stage";
import {
  GuideAsk,
  type GuidedStepProps,
  GuideLoading,
  GuidePage,
  useGuideAction,
} from "@/components/onboarding/guide-page";
import {
  AlsoShares,
  helpPoints,
  OfferFields,
  OfferPreview,
  useMentorProfile,
} from "@/components/onboarding/mentor-step";
import {
  CardFields,
  CardPreview,
  expireSharedProfile,
  factPoints,
  NetworkingStep,
  sharePoints,
  useShareProfile,
} from "@/components/onboarding/networking-step";
import { STEP_TITLES, useLeaveHandle } from "@/components/onboarding/onboarding-steps";
import { useLocale } from "@/lib/i18n";
import { attendsAsParticipant, keepGuidePlace } from "@/lib/onboarding";
import { useSessionContext } from "@/lib/session";

/**
 * H55, H61: somebody asked about both profiles answers once. The page says whether they are also
 * offering help, so Back, a reload and a trip to GitHub keep the answer.
 */
export function BothProfilesStep(props: GuidedStepProps) {
  const { guide, allowed, pending, decide } = props;
  const { t } = useLocale();
  const { me } = useSessionContext();
  const part = guide.part as SharePart | BothPart;
  const share = useShareProfile();
  const mentor = useMentorProfile();
  const action = useGuideAction();
  const onCard = part === "card" || part === "bothCard";
  useLeaveHandle({
    dirty: onCard ? share.changed() : part === "bothOffer" && mentor.changed(),
    draft: async () => (!onCard || share.leavable()) && (await action.saved(keep)),
  });

  if (!me) return null;
  if (!share.stored || !mentor.stored) {
    const failed = share.error ? share : mentor;
    return (
      <GuideLoading title={t(STEP_TITLES.both)} error={failed.error} onRetry={failed.reload} />
    );
  }
  // Teams or everybody already see something: the questions about each profile say what changes.
  if (part === "ask" && share.isPublic) return <NetworkingStep {...props} />;

  const participant = attendsAsParticipant(me);
  const listed = isListed(share.stored.preview);
  const state = {
    busy: pending || action.busy || share.photoBusy,
    error: action.error,
    moved: share.moved || mentor.moved,
  };

  async function keep() {
    await share.keep();
    await mentor.keep();
  }

  async function recheck() {
    const [shared, offered] = await Promise.all([share.recheck(), mentor.recheck()]);
    return shared && offered && { shared, offered };
  }

  async function decline() {
    const now = await recheck();
    if (!now) return false;
    share.finish(await share.answer(now.shared, false));
    mentor.finish();
    decide("decline");
  }

  async function shareOnly() {
    if (!share.complete()) return guide.go("card");
    const now = await recheck();
    if (!now) return false;
    share.finish(await share.answer(now.shared, true));
    mentor.finish();
    expireSharedProfile();
    decide("complete", undefined, "decline");
  }

  async function publishBoth() {
    if (!share.complete()) return guide.go("bothCard");
    const now = await recheck();
    if (!now) return false;
    // Hidden until the support profile shares it, so a failure in between publishes nothing.
    const visible = now.shared.directoryVisible || now.offered.published;
    share.finish(await share.answer(now.shared, visible));
    await mentor.publish(now.offered);
    decide("complete");
  }

  const later = allowed.includes("defer")
    ? () => {
        if (!onCard || share.leavable()) void action.run(keep, () => decide("defer"));
      }
    : undefined;

  if (part === "ask")
    return (
      <GuideAsk
        title={t("bothAskTitle")}
        points={
          <JourneyPoints
            points={[...helpPoints(participant, t), ...sharePoints({ participant, listed }, t)]}
          />
        }
        answers={[
          {
            id: "both",
            label: t("bothYes"),
            effect: t("bothYesEffect"),
            onChoose: () => guide.go("bothCard"),
          },
          {
            id: "share",
            label: t("bothShareOnly"),
            effect: t("shareYesEffect"),
            onChoose: () => guide.go("card"),
          },
          {
            id: "no",
            label: t("shareNo"),
            effect: t("shareNoEffect"),
            onChoose: () => void action.run(decline),
          },
        ]}
        later={later}
        state={state}
      />
    );

  const page = { guide, later, state };
  if (onCard)
    return (
      <GuidePage
        {...page}
        title="shareNameTitle"
        primary={t("onboardingContinue")}
        onPrimary={() => {
          if (share.check()) void action.run(keep, guide.next);
        }}
      >
        <CardFields share={share} returnTo={() => keepGuidePlace(me.id, "both", part)} />
      </GuidePage>
    );

  if (part === "bothOffer")
    return (
      <GuidePage
        {...page}
        title="mentorOfferTitle"
        primary={t("onboardingContinue")}
        onPrimary={() => void action.run(keep, guide.next)}
      >
        <OfferFields mentor={mentor} disabled={state.busy} />
      </GuidePage>
    );

  if (part === "bothPreview")
    return (
      <GuidePage
        {...page}
        title="mentorReadyTitle"
        primary={t("mentorConfirm")}
        onPrimary={() => void action.run(publishBoth)}
      >
        <AlsoShares participant={participant} listed={listed} />
        <CardPreview share={share}>
          <div className="border-t border-border pt-(--space-within-section)">
            <OfferPreview mentor={mentor} />
          </div>
        </CardPreview>
      </GuidePage>
    );

  return (
    <GuidePage
      {...page}
      title="shareReadyTitle"
      primary={t("shareConfirm")}
      onPrimary={() => void action.run(shareOnly)}
    >
      <JourneyPoints points={factPoints({ participant, listed }, t)} />
      <h2 className="type-section-title">{t("sharePreviewTitle")}</h2>
      <CardPreview share={share} />
    </GuidePage>
  );
}
