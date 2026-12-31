import {
  BOTH_PARTS,
  type BothPart,
  isListed,
  SHARE_PARTS,
  type SharePart,
} from "@hackos/shared/guided-profile";
import { useState } from "react";
import {
  ChoiceCard,
  Dock,
  Failure,
  GuidePage,
  PointList,
  StepLoading,
  useDecide,
  useGuide,
  Why,
} from "@/components/onboarding-frame";
import {
  AlsoShares,
  helpPoints,
  MentorStep,
  OfferFields,
  OfferPreview,
  useMentorProfile,
} from "@/components/onboarding-mentor-step";
import {
  CardFields,
  CardPreview,
  factPoints,
  NetworkingStep,
  sharePoints,
  useShareProfile,
} from "@/components/onboarding-share-step";
import { SectionTitle } from "@/components/page-section";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { attendsAsParticipant } from "@/lib/onboarding-journey";

/** H55, H61: somebody asked about both profiles answers once; the page keeps the answer. */
export function BothProfilesStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const sharing = useDecide("networking", onDone);
  const mentoring = useDecide("mentor_profile", onDone);
  const guide = useGuide<SharePart | BothPart>("both", SHARE_PARTS, BOTH_PARTS);
  const share = useShareProfile();
  const mentor = useMentorProfile();
  const [choice, setChoice] = useState<"both" | "share" | "leave" | null>(null);
  const [apart, setApart] = useState<"networking" | "mentor_profile" | null>(null);
  const { part } = guide;
  if (apart === "networking") return <NetworkingStep onDone={() => setApart("mentor_profile")} />;
  if (apart === "mentor_profile") return <MentorStep onDone={onDone} />;
  if (!share.stored || !mentor.stored || !part) {
    const failed = share.error ? share : mentor;
    return (
      <StepLoading
        error={failed.error}
        onRetry={() => void failed.retry()}
        later={failed.error ? postpone() : undefined}
      />
    );
  }
  // Teams or everybody already see something: the questions about each profile say what changes.
  if (part === "ask" && share.isPublic) {
    setApart("networking");
    return null;
  }

  const participant = attendsAsParticipant(me);
  const listed = isListed(share.stored.preview);

  function postpone() {
    if (!sharing.exit || !mentoring.exit) return undefined;
    return {
      disabled: sharing.busy,
      onPress: () =>
        void sharing.run(async () => {
          if (share.draft && mentor.draft) await keep();
          await sharing.postpone();
          await mentoring.postpone();
        }),
    };
  }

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
    if (!now) {
      setChoice(null);
      return false;
    }
    await share.answer(now.shared, false);
    await sharing.record("decline");
    await mentoring.record("decline");
    guide.forget();
  }

  async function shareOnly() {
    const now = await recheck();
    if (!now) return false;
    await share.answer(now.shared, true);
    await sharing.record("complete");
    await mentoring.record("decline");
    guide.forget();
  }

  async function publishBoth() {
    const now = await recheck();
    if (!now) return false;
    // Hidden until the support profile shares it, so a failure in between publishes nothing.
    await share.answer(now.shared, now.shared.directoryVisible || now.offered.published);
    await mentor.publish(now.offered);
    await sharing.record("complete");
    await mentoring.record("complete");
    guide.forget();
  }

  if (part === "ask") {
    const answers = [
      { id: "both", label: "bothYes", effect: "bothYesEffect" },
      { id: "share", label: "bothShareOnly", effect: "shareYesEffect" },
      { id: "leave", label: "shareNo", effect: "shareNoEffect" },
    ] as const;
    return (
      <Why
        key={part}
        title={t("bothAskTitle")}
        points={[...helpPoints(participant), ...sharePoints(participant, listed)]}
        choices={answers.map(({ id, label, effect }) => (
          <ChoiceCard
            key={id}
            label={t(label)}
            consequence={t(effect)}
            selected={choice === id}
            disabled={sharing.busy}
            onPress={() => setChoice(id)}
          />
        ))}
        actions={
          <Dock
            primary={{
              label: t("onboardingContinue"),
              busy: sharing.busy,
              disabled: choice === null,
              onPress: () => {
                if (choice === "leave") void sharing.run(decline);
                else guide.go(choice === "both" ? "bothCard" : "card");
              },
            }}
            later={postpone()}
          >
            <Failure error={sharing.error} />
          </Dock>
        }
      />
    );
  }

  const page = { guide, error: sharing.error, later: postpone() };
  if (part === "card" || part === "bothCard") {
    return (
      <GuidePage
        key={part}
        {...page}
        title="shareNameTitle"
        primary={{
          label: t("onboardingContinue"),
          busy: sharing.busy || share.photoBusy,
          onPress: () => {
            if (share.check()) void sharing.run(keep, guide.next);
          },
        }}
      >
        <CardFields share={share} />
      </GuidePage>
    );
  }
  if (part === "bothOffer") {
    return (
      <GuidePage
        key={part}
        {...page}
        title="mentorOfferTitle"
        primary={{
          label: t("onboardingContinue"),
          busy: sharing.busy,
          onPress: () => void sharing.run(keep, guide.next),
        }}
      >
        <OfferFields mentor={mentor} />
      </GuidePage>
    );
  }
  const offering = part === "bothPreview";
  return (
    <GuidePage
      key={part}
      {...page}
      title={offering ? "mentorReadyTitle" : "shareReadyTitle"}
      primary={{
        label: t(offering ? "mentorConfirm" : "shareConfirm"),
        busy: sharing.busy,
        onPress: () => void sharing.run(offering ? publishBoth : shareOnly),
      }}
    >
      {offering ? (
        <AlsoShares listed={listed} />
      ) : (
        <>
          <PointList points={factPoints({ participant, listed })} />
          <SectionTitle>{t("sharePreviewTitle")}</SectionTitle>
        </>
      )}
      <CardPreview share={share} />
      {offering ? <OfferPreview mentor={mentor} /> : null}
    </GuidePage>
  );
}
