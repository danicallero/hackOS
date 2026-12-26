"use client";

import {
  isListed,
  previewWithDraft,
  SHARE_FIELDS,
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
import { useEffect, useRef, useState } from "react";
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
  type GithubAccountStatus,
  HeadlineField,
  LinksEditor,
  ProfileVisibilityFields,
  type PublicProfile,
  profileBody,
  type Settings,
  settingsFrom,
} from "@/components/profile/public-profile-form";
import { useGuidedProfile } from "@/hooks/use-guided-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { DirectoryEntry } from "@/lib/directory";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { openGithubLink } from "@/lib/github-link";
import type { MyHelperProfile } from "@/lib/help-desk";
import { type Translate, useLocale } from "@/lib/i18n";
import { attendsAsParticipant, keepGuidePlace } from "@/lib/onboarding";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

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

/**
 * H55: one question per page. Consent is only the last page's button: until then nothing is shared,
 * and somebody who already shares keeps showing what they had.
 */
export function NetworkingStep({ guide, allowed, pending, decide }: GuidedStepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const part = guide.part as SharePart;
  const profile = useGuidedProfile<Stored, Settings>({
    guide: "networking",
    read: readStored,
    isPublic: ({ directoryVisible, onHelpDesk }) => directoryVisible || onHelpDesk,
    audience: ({ directoryVisible, onHelpDesk }) => [directoryVisible, onHelpDesk],
    draftOf: settingsFrom,
    save: (stored, change) => write(stored, { ...validLinks(change), directoryVisible: false }),
    comparable: withoutLinkIds,
  });
  const { stored, draft, patch } = profile;
  const action = useGuideAction();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [invalidLinks, setInvalidLinks] = useState<string[]>([]);
  const page = useRef<HTMLDivElement>(null);

  const fields: readonly (keyof Settings)[] = SHARE_FIELDS[part];
  const changed = Object.keys(profile.changes(fields)).length > 0;
  const valid = () => {
    if (!overLimit(draft?.bio ?? "", BIO_MAX) || part !== "bio") return true;
    focusFirstInvalid(page.current);
    return false;
  };
  useLeaveHandle({
    dirty: changed,
    draft: async () => {
      if (!valid()) return false;
      let saved = false;
      await action.run(
        () => profile.keep(fields),
        () => {
          saved = true;
        },
      );
      return saved;
    },
  });

  if (!me) return null;
  if (!stored || !draft)
    return (
      <GuideLoading
        title={t(STEP_TITLES.networking)}
        error={profile.error}
        onRetry={profile.reload}
      />
    );

  const shared = stored.directoryVisible;
  const seen = profile.isPublic;
  const teamsOnly = seen && !shared;
  const participant = attendsAsParticipant(me);
  const listed = isListed(stored.preview);
  const entry = previewWithDraft(stored, draft, me);
  const state = {
    busy: pending || action.busy || photoBusy,
    error: action.error,
    moved: profile.moved,
  };

  async function leaveAsItIs() {
    const now = await profile.recheck();
    if (!now) return false;
    profile.finish(shared ? now : await write(now, { directoryVisible: false }, true));
    decide(shared ? "complete" : "decline");
  }

  async function publish() {
    // Another page's answer can still be wrong if this one was opened by its address.
    if (overLimit(draft?.bio ?? "", BIO_MAX)) return guide.go("bio");
    if (invalidSocialIds(draft?.socials ?? []).length > 0) return guide.go("link");
    const now = await profile.recheck();
    if (!now) return false;
    const answers = profile.changes(Object.values(SHARE_FIELDS).flat());
    profile.finish(await write(now, { ...answers, directoryVisible: true }, true));
    expireServerStatePrefix(["directory"]);
    expireServerStatePrefix(["helpdesk"]);
    decide("complete");
  }

  if (part === "ask")
    return (
      <GuideAsk
        title={t(shared ? "shareAskTitleShared" : "shareAskTitle")}
        points={
          <JourneyPoints
            points={[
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
              {
                id: "remember",
                icon: SparkleIcon,
                title: t("shareWhyRememberTitle"),
                body: t("shareWhyRememberBody"),
              },
            ]}
          />
        }
        yes={{
          label: t(shared ? "guideReview" : "shareYes"),
          effect: t(
            shared ? "guideReviewEffect" : teamsOnly ? "shareYesEffectHelpDesk" : "shareYesEffect",
          ),
        }}
        no={{
          label: t(shared ? "guideKeep" : "shareNo"),
          effect: t(
            shared ? "shareKeepEffect" : teamsOnly ? "shareNoEffectHelpDesk" : "shareNoEffect",
          ),
        }}
        onYes={guide.next}
        onNo={() => void action.run(leaveAsItIs)}
        state={state}
      />
    );

  const later = allowed.includes("defer")
    ? () => {
        if (valid())
          void action.run(
            () => profile.keep(fields),
            () => decide("defer"),
          );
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
        {/* Before the card, which every page has shown already: this is what the button accepts. */}
        {!shared && (
          <>
            <JourneyPoints points={factPoints({ participant, listed }, t)} />
            <h2 className="type-section-title">{t("sharePreviewTitle")}</h2>
          </>
        )}
        <JourneyCard className="space-y-(--space-within-section)">
          <PersonCard entry={entry} role={entry.roleName} />
          <PreviewDetails
            entry={entry}
            // While it is hidden the server does not name it, so the card cannot either.
            unnamedProject={draft.showProject && !stored.showProject}
          />
        </JourneyCard>
        <p className="max-w-prose text-muted-foreground text-pretty">{t("sharePreviewMore")}</p>
      </GuidePage>
    );

  function goOn() {
    if (!valid()) return;
    if (part === "link") {
      const invalid = invalidSocialIds(draft?.socials ?? []);
      setInvalidLinks(invalid);
      if (invalid.length > 0) return focusFirstInvalid(page.current);
    }
    void action.run(() => profile.keep(fields), guide.next);
  }

  const empty =
    (part === "headline" && !draft.headline.trim()) ||
    (part === "bio" && !draft.bio.trim()) ||
    (part === "link" && entry.socials.length === 0);
  // The photo is saved apart, so it would show at once where the stored one does.
  const ownPhoto = part === "name" && !(seen && stored.showPhoto);
  const question = QUESTIONS[part];
  return (
    <GuidePage
      guide={guide}
      title={question.title}
      lead={question.lead}
      primary={t(empty && !changed ? "skip" : "onboardingContinue")}
      onPrimary={goOn}
      later={later}
      state={state}
    >
      <JourneyCard ref={page}>
        {part === "name" && (
          <ProfileVisibilityFields
            settings={draft}
            onChange={patch}
            rows
            // The card already closes the list.
            className="border-y-0"
            participant={participant || entry.projects.length > 0}
            without={[
              ...(me.image ? [] : (["showPhoto"] as const)),
              ...(me.surname ? [] : (["showSurname"] as const)),
            ]}
          />
        )}
        {part === "headline" && (
          <HeadlineField
            labelHidden
            participant={participant}
            value={draft.headline}
            onChange={(headline) => patch({ headline })}
          />
        )}
        {part === "bio" && (
          <BioField labelHidden value={draft.bio} onChange={(bio) => patch({ bio })} />
        )}
        {part === "link" && (
          <LinkQuestion
            draft={draft}
            invalid={invalidLinks}
            // The account link is saved apart, so it would show at once on a profile others see.
            withGithub={!seen}
            onChange={(change) => {
              setInvalidLinks([]);
              patch(change);
            }}
          />
        )}
      </JourneyCard>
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
                    onBusyChange: setPhotoBusy,
                  }}
                />
              ) : undefined
            }
          />
        </section>
      </JourneyCard>
    </GuidePage>
  );
}

const QUESTIONS = {
  name: { title: "shareNameTitle", lead: undefined },
  headline: { title: "shareHeadlineTitle", lead: "shareHeadlineLead" },
  bio: { title: "shareBioTitle", lead: "shareBioLead" },
  link: { title: "shareLinkTitle", lead: "shareLinkLead" },
} as const;

function LinkQuestion({
  draft,
  invalid,
  withGithub,
  onChange,
}: {
  draft: Settings;
  invalid: string[];
  withGithub: boolean;
  onChange: (change: Partial<Settings>) => void;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const [linking, setLinking] = useState(false);
  const github = useServerResource<GithubAccountStatus>(
    ["me-github"],
    (signal) => api.get<GithubAccountStatus>("/api/me/github", { signal }),
    { enabled: withGithub },
  );
  // Back from GitHub can restore this page from the browser's cache, still "leaving".
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => event.persisted && setLinking(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function link() {
    setLinking(true);
    // GitHub returns to the step alone, which opens on the page kept here.
    if (me) keepGuidePlace(me.id, "networking", "link");
    try {
      await openGithubLink("onboarding");
    } catch (cause) {
      setLinking(false);
      toast.error(apiErrorText(cause, t, t("githubLinkFailed")), { compactTitle: "GitHub" });
    }
  }

  return (
    <LinksEditor
      labelHidden
      links={draft.socials.length > 0 ? draft.socials : [blankLink()]}
      onChange={(socials) => onChange({ socials })}
      maximum={1}
      invalid={invalid}
      github={
        withGithub ? { status: github.data ?? null, linking, onLink: () => void link() } : undefined
      }
      showGithub={draft.showGithub}
      onShowGithubChange={(showGithub) => onChange({ showGithub })}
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
