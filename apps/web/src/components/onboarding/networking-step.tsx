"use client";

import {
  CARD_FIELDS,
  isListed,
  previewWithDraft,
  type SharePart,
  shareFacts,
} from "@hackos/shared/guided-profile";
import { invalidSocialIds, savedSocials } from "@hackos/shared/social-links";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { HammerIcon } from "@phosphor-icons/react/dist/csr/Hammer";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useRef, useState } from "react";
import { overLimit } from "@/components/common/character-count";
import { JourneyCard, JourneyPoints } from "@/components/journey/journey-stage";
import {
  GuideAsk,
  type GuidedStepProps,
  GuideLoading,
  GuidePage,
  useGuideAction,
} from "@/components/onboarding/guide-page";
import { STEP_TITLES, useLeaveHandle } from "@/components/onboarding/onboarding-steps";
import { PersonCard } from "@/components/profile/person-card";
import { ProfilePhoto } from "@/components/profile/profile-photo";
import {
  BIO_MAX,
  BioField,
  blankLink,
  HeadlineField,
  LinksEditor,
  ProfileVisibilityFields,
  type PublicProfile,
  profileBody,
  type Settings,
  settingsFrom,
} from "@/components/profile/public-profile-form";
import { useGuidedProfile } from "@/hooks/use-guided-profile";
import { useLinkedAccounts } from "@/hooks/use-linked-accounts";
import { api } from "@/lib/api";
import type { DirectoryEntry } from "@/lib/directory";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import type { MyHelperProfile } from "@/lib/help-desk";
import { type Translate, useLocale } from "@/lib/i18n";
import { attendsAsParticipant, keepGuidePlace } from "@/lib/onboarding";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";

const FACT_ICON = {
  contacts: UsersIcon,
  screens: MonitorIcon,
  gallery: HammerIcon,
  listed: IdentificationBadgeIcon,
  off: EyeSlashIcon,
} as const;

/** H55: what sharing publishes, in both steps that can do it. */
export const factPoints = (facts: Parameters<typeof shareFacts>[0], t: Translate) =>
  shareFacts(facts).map(({ id, title, body }) => ({
    id,
    icon: FACT_ICON[id],
    title: t(title),
    body: t(body),
  }));

/** H55: why somebody would share, in both steps that ask it. */
export const sharePoints = (
  { participant, listed }: { participant: boolean; listed: boolean },
  t: Translate,
) => [
  {
    id: "scan",
    icon: UsersIcon,
    title: t("shareWhyScanTitle"),
    body: t(participant ? "shareWhyScanBody" : "shareWhyScanBodyGuest"),
  },
  {
    id: "seen",
    icon: EyeIcon,
    title: t("shareWhySeenTitle"),
    body: t(listed ? "shareWhySeenBodyListed" : "shareWhySeenBody"),
  },
];

interface Stored extends PublicProfile {
  /** H61, H63: teams see the whole profile at the help desk, even one that is not shared. */
  onHelpDesk: boolean;
}

async function readStored(signal?: AbortSignal): Promise<Stored> {
  const [profile, helper] = await Promise.all([
    api.get<PublicProfile>("/api/me/public-profile", { signal }),
    api.get<MyHelperProfile>("/api/me/helper-profile", { signal }),
  ]);
  return { ...profile, onHelpDesk: helper.eligible && helper.published };
}

async function write(
  stored: Stored,
  change: Partial<Settings> & { directoryVisible: boolean },
  completeOnboarding?: true,
): Promise<Stored> {
  const profile = await api.put<PublicProfile>("/api/me/public-profile", {
    ...profileBody({ ...settingsFrom(stored), ...change }),
    ...(completeOnboarding && { completeOnboarding }),
  });
  expireServerStatePrefix(["me", "public-profile"]);
  return { ...profile, onHelpDesk: stored.onHelpDesk };
}

/** A link the server refuses would lose the whole answer, and the page says it is not saved. */
function validLinks(change: Partial<Settings>): Partial<Settings> {
  if (!change.socials) return change;
  const invalid = invalidSocialIds(change.socials);
  return { ...change, socials: change.socials.filter((link) => !invalid.includes(link.id)) };
}

const withoutLinkIds = (draft: Settings): Settings => ({
  ...draft,
  socials: savedSocials(draft.socials).map((link) => ({ ...link, id: "" })),
});

/** H55: the public profile while the journey fills it in, with the page where it is written. */
export function useShareProfile() {
  const { me } = useSessionContext();
  const profile = useGuidedProfile<Stored, Settings>({
    guide: "networking",
    read: readStored,
    isPublic: ({ directoryVisible, onHelpDesk }) => directoryVisible || onHelpDesk,
    audience: ({ directoryVisible, onHelpDesk }) => [directoryVisible, onHelpDesk],
    draftOf: settingsFrom,
    save: (stored, change) => write(stored, { ...validLinks(change), directoryVisible: false }),
    comparable: withoutLinkIds,
  });
  const [photoBusy, setPhotoBusy] = useState(false);
  const [invalidLinks, setInvalidLinks] = useState<string[]>([]);
  const page = useRef<HTMLDivElement>(null);
  const { stored, draft } = profile;
  const complete = () =>
    !overLimit(draft?.bio ?? "", BIO_MAX) && invalidSocialIds(draft?.socials ?? []).length === 0;
  const refuse = () => {
    focusFirstInvalid(page.current);
    return false;
  };
  return {
    ...profile,
    page,
    photoBusy,
    setPhotoBusy,
    invalidLinks,
    setInvalidLinks,
    entry: stored && draft && previewWithDraft(stored, draft, me),
    changed: () => Object.keys(profile.changes(CARD_FIELDS)).length > 0,
    keep: () => profile.keep(CARD_FIELDS),
    /** Another page's answer can still be wrong if this one was opened by its address. */
    complete,
    /** Whether the page can be left; an unfinished link is only dropped. */
    leavable: () => !overLimit(draft?.bio ?? "", BIO_MAX) || refuse(),
    /** Whether the page can go on, with its errors shown when it cannot. */
    check: () => {
      setInvalidLinks(invalidSocialIds(draft?.socials ?? []));
      return complete() || refuse();
    },
    /** Saves what was written, shared when `directoryVisible` says so, as this edition's answer. */
    answer: (now: Stored, directoryVisible: boolean) =>
      write(now, { ...profile.changes(CARD_FIELDS), directoryVisible }, true),
  };
}

type ShareProfile = ReturnType<typeof useShareProfile>;

export function expireSharedProfile() {
  expireServerStatePrefix(["directory"]);
  expireServerStatePrefix(["helpdesk"]);
}

/** H55: everything about the public profile on one page, under the card it draws. */
export function CardFields({ share, returnTo }: { share: ShareProfile; returnTo: () => void }) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const { stored, draft, entry, patch, setInvalidLinks } = share;
  if (!me || !stored || !draft || !entry) return null;
  const participant = attendsAsParticipant(me);
  // The photo is saved apart, so it would show at once where the stored one does.
  const ownPhoto = !(share.isPublic && stored.showPhoto);
  return (
    <>
      <JourneyCard>
        <section aria-label={t("sharePreviewTitle")}>
          <PersonCard
            entry={{ ...entry, cvUrl: null }}
            role={entry.roleName}
            avatar={
              ownPhoto ? (
                <ProfilePhoto
                  size="lg"
                  hidden={!draft.showPhoto}
                  publicProfile={{
                    savesSwitch: true,
                    onShown: () => patch({ showPhoto: true }),
                    onBusyChange: share.setPhotoBusy,
                  }}
                />
              ) : undefined
            }
          />
        </section>
      </JourneyCard>
      <JourneyCard ref={share.page} className="space-y-(--space-within-section)">
        <ProfileVisibilityFields
          settings={draft}
          onChange={patch}
          rows
          className="border-t-0"
          participant={participant || entry.projects.length > 0}
          without={[
            ...(me.image ? [] : (["showPhoto"] as const)),
            ...(me.surname ? [] : (["showSurname"] as const)),
          ]}
        />
        <HeadlineField
          participant={participant}
          value={draft.headline}
          onChange={(headline) => patch({ headline })}
        />
        <BioField value={draft.bio} onChange={(bio) => patch({ bio })} />
        <LinkFields
          draft={draft}
          invalid={share.invalidLinks}
          // The account link is saved apart, so it would show at once on a profile others see.
          withAccounts={!share.isPublic}
          returnTo={returnTo}
          onChange={(change) => {
            setInvalidLinks([]);
            patch(change);
          }}
        />
      </JourneyCard>
    </>
  );
}

/** The card as others will see it, before the button that shares it. */
export function CardPreview({
  share,
  children,
}: {
  share: ShareProfile;
  children?: React.ReactNode;
}) {
  const { stored, draft, entry } = share;
  if (!stored || !draft || !entry) return null;
  return (
    <JourneyCard className="space-y-(--space-within-section)">
      <PersonCard entry={entry} role={entry.roleName} />
      <PreviewDetails
        entry={entry}
        // While it is hidden the server does not name it, so the card cannot either.
        unnamedProject={draft.showProject && !stored.showProject}
      />
      {children}
    </JourneyCard>
  );
}

/**
 * H55: consent is only the last page's button: until then nothing is shared, and somebody who
 * already shares keeps showing what they had.
 */
export function NetworkingStep({ guide, allowed, pending, decide }: GuidedStepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const part = guide.part as SharePart;
  const share = useShareProfile();
  const { stored } = share;
  const action = useGuideAction();
  useLeaveHandle({
    dirty: part === "card" && share.changed(),
    draft: async () => share.leavable() && (await action.saved(share.keep)),
  });

  if (!me) return null;
  if (!stored)
    return (
      <GuideLoading title={t(STEP_TITLES.networking)} error={share.error} onRetry={share.reload} />
    );

  const shared = stored.directoryVisible;
  const teamsOnly = share.isPublic && !shared;
  const participant = attendsAsParticipant(me);
  const listed = isListed(stored.preview);
  const state = {
    busy: pending || action.busy || share.photoBusy,
    error: action.error,
    moved: share.moved,
  };

  async function leaveAsItIs() {
    const now = await share.recheck();
    if (!now) return false;
    share.finish(shared ? now : await write(now, { directoryVisible: false }, true));
    decide(shared ? "complete" : "decline");
  }

  async function publish() {
    if (!share.complete()) return guide.go("card");
    const now = await share.recheck();
    if (!now) return false;
    share.finish(await share.answer(now, true));
    expireSharedProfile();
    decide("complete");
  }

  if (part === "ask")
    return (
      <GuideAsk
        title={t(shared ? "shareAskTitleShared" : "shareAskTitle")}
        points={
          <JourneyPoints
            points={[
              ...sharePoints({ participant, listed }, t),
              {
                id: "remember",
                icon: SparkleIcon,
                title: t("shareWhyRememberTitle"),
                body: t("shareWhyRememberBody"),
              },
            ]}
          />
        }
        answers={[
          {
            id: "yes",
            label: t(shared ? "guideReview" : "shareYes"),
            effect: t(
              shared
                ? "guideReviewEffect"
                : teamsOnly
                  ? "shareYesEffectHelpDesk"
                  : "shareYesEffect",
            ),
            onChoose: guide.next,
          },
          {
            id: "no",
            label: t(shared ? "guideKeep" : "shareNo"),
            effect: t(
              shared ? "shareKeepEffect" : teamsOnly ? "shareNoEffectHelpDesk" : "shareNoEffect",
            ),
            onChoose: () => void action.run(leaveAsItIs),
          },
        ]}
        state={state}
      />
    );

  const later = allowed.includes("defer")
    ? () => {
        if (share.leavable()) void action.run(share.keep, () => decide("defer"));
      }
    : undefined;

  if (part === "preview")
    return (
      <GuidePage
        guide={guide}
        title={shared ? "sharePreviewTitleShared" : "shareReadyTitle"}
        primary={t(shared ? "saveChanges" : "shareConfirm")}
        onPrimary={() => void action.run(publish)}
        later={later}
        state={state}
      >
        {/* Before the card, which the page before has shown already: this is what the button accepts. */}
        {!shared && (
          <>
            <JourneyPoints points={factPoints({ participant, listed }, t)} />
            <h2 className="type-section-title">{t("sharePreviewTitle")}</h2>
          </>
        )}
        <CardPreview share={share} />
      </GuidePage>
    );

  return (
    <GuidePage
      guide={guide}
      title="shareNameTitle"
      primary={t("onboardingContinue")}
      onPrimary={() => {
        if (share.check()) void action.run(share.keep, guide.next);
      }}
      later={later}
      state={state}
    >
      <CardFields share={share} returnTo={() => keepGuidePlace(me.id, "networking", "card")} />
    </GuidePage>
  );
}

function LinkFields({
  draft,
  invalid,
  withAccounts,
  returnTo,
  onChange,
}: {
  draft: Settings;
  invalid: string[];
  withAccounts: boolean;
  /** Keeps the page: the way back from GitHub opens the step alone. */
  returnTo: () => void;
  onChange: (change: Partial<Settings>) => void;
}) {
  const { accounts } = useLinkedAccounts({
    enabled: withAccounts,
    returnTo: "onboarding",
    onLeave: () => {
      returnTo();
      return undefined;
    },
  });

  return (
    <LinksEditor
      links={draft.socials.length > 0 ? draft.socials : [blankLink()]}
      onChange={(socials) => onChange({ socials })}
      maximum={1}
      invalid={invalid}
      accounts={withAccounts ? accounts : []}
      shown={draft}
      onShownChange={onChange}
    />
  );
}

/** What the reader's page draws under the card: the companies, the talks and the project. */
function PreviewDetails({
  entry,
  unnamedProject,
}: {
  entry: DirectoryEntry;
  unnamedProject: boolean;
}) {
  const { t } = useLocale();
  const talks = entry.activities ?? [];
  const companies = entry.enterprises ?? [];
  const { projects, challenges } = entry;
  const rows = [
    {
      label: t(companies.length === 1 ? "helpDeskCompany" : "profileCompanies"),
      names: companies.map((company) => company.name),
    },
    {
      label: t(talks.length === 1 ? "talk" : "profileTalks"),
      names: talks.map((talk) => talk.title),
    },
    {
      label: t(projects.length > 1 ? "publicProfileProjects" : "publicProfileProject"),
      names: unnamedProject
        ? [t("publicProfileShowProject")]
        : projects.map((project) => project.name),
    },
    {
      label: t(challenges.length === 1 ? "challenge" : "challenges"),
      names: challenges.map((challenge) => challenge.name),
    },
  ].filter(({ names }) => names.length > 0);
  if (rows.length === 0) return null;
  return (
    <dl className="space-y-3 border-t border-border pt-(--space-within-section)">
      {rows.map(({ label, names }) => (
        <div key={label}>
          <dt className="type-meta">{label}</dt>
          <dd className="wrap-anywhere">{names.join(", ")}</dd>
        </div>
      ))}
    </dl>
  );
}
