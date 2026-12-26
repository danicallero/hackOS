import { useState } from "react";
import { View } from "react-native";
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
import { SectionTitle } from "@/components/page-section";
import { ProfileCard } from "@/components/profile-card";
import {
  DetailRow,
  PROFILE_ROW_INSET,
  ProfileFieldRow,
  VisibilityToggle,
} from "@/components/profile-parts";
import { ProfilePhotoMenu } from "@/components/profile-photo-menu";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialLinksEditor } from "@/components/social-links-editor";
import type { SymbolViewProps } from "@/components/symbol";
import { UserAvatar } from "@/components/user-avatar";
import type { DirectoryEntry } from "@/lib/directory";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import {
  BIO_MAX,
  draftFromProfile,
  fetchNetworkingProfile,
  HEADLINE_MAX,
  invalidSocialIds,
  type NetworkingDraft,
  type NetworkingProfile,
  previewWithDraft,
  savedSocials,
  saveNetworkingProfile,
} from "@/lib/networking-profile";
import { attendsAsParticipant } from "@/lib/onboarding-journey";
import { iconForRole } from "@/lib/role-filters";
import { useGithubLink } from "@/lib/use-github-link";
import { useGuidedProfile } from "@/lib/use-guided-profile";
import { useKeyboardOpen } from "@/lib/use-keyboard-open";
import { space } from "@/theme";

const PARTS = ["ask", "name", "headline", "bio", "link", "preview"] as const;
type Part = (typeof PARTS)[number];
const LAST = PARTS.length - 1;

/** What each question saves, and nothing else. */
const FIELDS = {
  ask: [],
  name: ["showSurname", "showPhoto", "showProject"],
  headline: ["headline"],
  bio: ["bio"],
  link: ["socials", "showGithub"],
  preview: [],
} as const satisfies Record<Part, readonly (keyof NetworkingDraft)[]>;

const AVATAR_SIZE = 88;

/**
 * H55: what sharing a profile publishes, said before the button that does it. The gallery names a
 * member who shares even with the project hidden on the profile (H18), and speakers and company
 * representatives are listed, so their profile opens for anyone (H44, H48).
 */
export function shareFacts({
  participant,
  listed = false,
}: {
  participant: boolean;
  listed?: boolean;
}): Point[] {
  return [
    { icon: "person.2", title: "shareFactContactsTitle", body: "shareFactContactsBody" },
    { icon: "tv", title: "networkingNoticeScreensTitle", body: "shareFactScreensBody" },
    ...(participant
      ? [{ icon: "hammer", title: "shareFactGalleryTitle", body: "shareFactGalleryBody" } as const]
      : []),
    ...(listed
      ? [
          {
            icon: "person.crop.circle",
            title: "shareFactListedTitle",
            body: "shareFactListedBody",
          } as const,
        ]
      : []),
    { icon: "eye.slash", title: "networkingNoticeOffTitle", body: "shareFactOffBody" },
  ];
}

const isListed = ({ activities, enterprises }: DirectoryEntry) =>
  Boolean(activities?.length || enterprises?.length);

const isShared = (profile: NetworkingProfile) => profile.directoryVisible;

function saveHidden(profile: NetworkingProfile, change: Partial<NetworkingDraft>, answers = false) {
  return saveNetworkingProfile(
    { ...draftFromProfile(profile), ...change, directoryVisible: false },
    undefined,
    answers,
  );
}

const withoutLinkIds = (draft: NetworkingDraft) => ({
  ...draft,
  socials: savedSocials(draft.socials),
});

/**
 * H55: one question per page. Consent is only the last page's button: until then nothing is shared,
 * and somebody who already shares keeps showing what they had.
 */
export function NetworkingStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const decide = useDecide("networking", onDone);
  const guide = useGuide("networking", PARTS);
  const profile = useGuidedProfile({
    read: fetchNetworkingProfile,
    isPublic: isShared,
    draftOf: draftFromProfile,
    save: saveHidden,
    comparable: withoutLinkIds,
  });
  const [choice, setChoice] = useState<"guide" | "leave" | null>(null);
  const [invalidLinks, setInvalidLinks] = useState<string[]>([]);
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
  const shared = profile.isPublic;
  const entry = previewWithDraft(stored, draft, me);

  async function leaveAsItIs() {
    const now = await profile.recheck();
    if (!now) {
      setChoice(null);
      return false;
    }
    if (!shared) await saveHidden(now, {}, true);
    await decide.record(shared ? "complete" : "decline");
    guide.forget();
  }

  async function publish() {
    const now = await profile.recheck();
    if (!now || !draft) return false;
    const answers = Object.fromEntries(
      Object.values(FIELDS)
        .flat()
        .map((field) => [field, draft[field]]),
    );
    await saveNetworkingProfile(
      { ...draftFromProfile(now), ...answers, directoryVisible: true },
      undefined,
      true,
    );
    await decide.record("complete");
    guide.forget();
  }

  if (part === "ask") {
    return (
      <Why
        key={part}
        title={t(shared ? "shareAskTitleShared" : "shareAskTitle")}
        points={[
          {
            icon: "person.2",
            title: "shareWhyScanTitle",
            body: attendsAsParticipant(me) ? "shareWhyScanBody" : "shareWhyScanBodyGuest",
          },
          {
            icon: "eye",
            title: "shareWhySeenTitle",
            body: isListed(stored.preview) ? "shareWhySeenBodyListed" : "shareWhySeenBody",
          },
          { icon: "sparkles", title: "shareWhyRememberTitle", body: "shareWhyRememberBody" },
        ]}
        choices={
          <>
            <ChoiceCard
              label={t(shared ? "guideReview" : "shareYes")}
              consequence={t(shared ? "guideReviewEffect" : "shareYesEffect")}
              selected={choice === "guide"}
              disabled={decide.busy}
              onPress={() => setChoice("guide")}
            />
            <ChoiceCard
              label={t(shared ? "guideKeep" : "shareNo")}
              consequence={t(shared ? "shareKeepEffect" : "shareNoEffect")}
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
          >
            <Failure error={decide.error} />
          </Dock>
        }
      />
    );
  }

  const page = {
    guide,
    last: LAST,
    error: decide.error,
    later: decide.exitAfter(() => profile.keep(FIELDS[part])),
  };

  if (part === "preview") {
    return (
      <GuidePage
        key={part}
        {...page}
        title={shared ? "sharePreviewTitleShared" : "shareReadyTitle"}
        primary={{
          label: t(shared ? "saveChanges" : "shareConfirm"),
          busy: decide.busy,
          onPress: () => void decide.run(publish),
        }}
      >
        {shared ? null : (
          // Before the card, which every page has shown already: this is what the button accepts.
          <>
            <PointList
              points={shareFacts({
                participant: attendsAsParticipant(me),
                listed: isListed(stored.preview),
              })}
            />
            <SectionTitle>{t("sharePreviewTitle")}</SectionTitle>
          </>
        )}
        <SharedCard entry={entry} />
        <PreviewDetails
          entry={entry}
          // While it is hidden the server does not name it, so the card cannot either.
          unnamedProject={draft.showProject && !stored.showProject}
        />
        <Lead text="sharePreviewMore" />
      </GuidePage>
    );
  }

  function goOn(current: Part) {
    if (current === "link") {
      const invalid = invalidSocialIds(draft?.socials ?? []);
      setInvalidLinks(invalid);
      if (invalid.length > 0) return;
    }
    void decide.run(() => profile.keep(FIELDS[current]), guide.next);
  }
  const empty =
    (part === "headline" && !draft.headline.trim()) ||
    (part === "bio" && !draft.bio.trim()) ||
    (part === "link" && !entry.socials.length);
  const question = {
    ...page,
    primary: {
      label: t(empty && !FIELDS[part].some(profile.changed) ? "skip" : "onboardingContinue"),
      busy: decide.busy,
      onPress: () => goOn(part),
    },
  };

  switch (part) {
    case "name":
      return (
        <GuidePage key={part} {...question} title="shareNameTitle" lead="shareNameLead">
          <SharedCard entry={entry} changePhoto={!shared} short />
          <NameSwitches entry={entry} draft={draft} onChange={profile.patch} />
        </GuidePage>
      );
    case "headline":
      return (
        <GuidePage key={part} {...question} title="shareHeadlineTitle" lead="shareHeadlineLead">
          <Section>
            <ProfileFieldRow
              icon="briefcase"
              name={t("publicProfileHeadlineWork")}
              prompt={t("add")}
              value={draft.headline}
              maxLength={HEADLINE_MAX}
              onChangeText={(headline) => profile.patch({ headline })}
            />
          </Section>
          <SharedCard entry={entry} short />
        </GuidePage>
      );
    case "bio":
      return (
        <GuidePage key={part} {...question} title="shareBioTitle" lead="shareBioLead">
          <Section>
            <ProfileFieldRow
              icon="text.alignleft"
              name={t("networkingBio")}
              prompt={t("add")}
              value={draft.bio}
              maxLength={BIO_MAX}
              onChangeText={(bio) => profile.patch({ bio })}
              paragraphs
            />
          </Section>
          <SharedCard entry={entry} short />
        </GuidePage>
      );
    case "link":
      return (
        <GuidePage key={part} {...question} title="shareLinkTitle" lead="shareLinkLead">
          <LinkQuestion
            draft={draft}
            invalid={invalidLinks}
            // The account link is saved apart, so it would show at once on a shared profile.
            withGithub={!shared}
            onChange={(change) => {
              setInvalidLinks([]);
              profile.patch(change);
            }}
          />
          <SharedCard entry={entry} short />
        </GuidePage>
      );
  }
}

/** The card others will open, filling up with each answer. `short` leaves out what no question asks. */
function SharedCard({
  entry,
  changePhoto = false,
  short = false,
}: {
  entry: DirectoryEntry;
  changePhoto?: boolean;
  short?: boolean;
}) {
  const { me } = useMeContext();
  const typing = useKeyboardOpen();
  if (short && typing) return null;
  return (
    // A link or a project opened from here would leave the question unanswered.
    <View pointerEvents={changePhoto ? "auto" : "none"} style={{ gap: space.lg }}>
      <ProfileCard
        data={short ? { ...entry, projects: [], challenges: [], helpTopics: [] } : entry}
        avatar={
          changePhoto ? (
            <ProfilePhotoMenu
              userId={me?.id}
              name={entry.displayName}
              image={me?.image}
              size={AVATAR_SIZE}
            />
          ) : (
            <UserAvatar
              userId={me?.id}
              name={entry.displayName}
              image={entry.photoUrl}
              size={AVATAR_SIZE}
            />
          )
        }
        cv={!short && entry.cvUrl ? { busy: false, onPress: () => {} } : undefined}
      />
    </View>
  );
}

function NameSwitches({
  entry,
  draft,
  onChange,
}: {
  entry: DirectoryEntry;
  draft: NetworkingDraft;
  onChange: (change: Partial<NetworkingDraft>) => void;
}) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const switches: {
    field: "showSurname" | "showPhoto" | "showProject";
    icon: SymbolViewProps["name"];
    label: MessageKey;
    offered: boolean;
  }[] = [
    {
      field: "showSurname",
      icon: "person",
      label: "networkingShowSurname",
      offered: Boolean(me?.surname),
    },
    {
      field: "showPhoto",
      icon: "photo",
      label: "networkingShowPhoto",
      offered: Boolean(me?.image),
    },
    {
      field: "showProject",
      icon: "hammer",
      label: "publicProfileShowProject",
      offered: attendsAsParticipant(me) || entry.projects.length > 0,
    },
  ];
  const offered = switches.filter((item) => item.offered);
  if (offered.length === 0) return null;
  return (
    <Section>
      {offered.map(({ field, icon, label }, index) => (
        <View key={field}>
          {index > 0 ? <Separator inset={PROFILE_ROW_INSET} /> : null}
          <DetailRow
            icon={icon}
            value={t(label)}
            dimmed={!draft[field]}
            trailing={
              <VisibilityToggle
                visible={draft[field]}
                label={t(label)}
                onChange={(shown) => onChange({ [field]: shown })}
              />
            }
          />
        </View>
      ))}
    </Section>
  );
}

function LinkQuestion({
  draft,
  invalid,
  withGithub,
  onChange,
}: {
  draft: NetworkingDraft;
  invalid: string[];
  withGithub: boolean;
  onChange: (change: Partial<NetworkingDraft>) => void;
}) {
  const github = useGithubLink();
  return (
    <>
      {withGithub && github.error ? (
        <RequestFeedback error={github.error} onRetry={() => void github.retry()} />
      ) : null}
      <SocialLinksEditor
        links={draft.socials}
        invalid={invalid}
        maximum={1}
        github={
          withGithub && github.account
            ? {
                ...github.account,
                shown: draft.showGithub,
                onShown: (showGithub) => onChange({ showGithub }),
                onLink: (selectAccount) => void github.link(selectAccount),
                linking: github.linking,
              }
            : undefined
        }
        onChange={(socials) => onChange({ socials })}
      />
    </>
  );
}

/** What the reader's page draws around the card: the role, the companies and the talks. */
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
  const rows: { key: string; icon: SymbolViewProps["name"]; label?: string; value: string }[] = [];
  if (entry.roleName) {
    rows.push({ key: "role", icon: iconForRole(entry.roleName), value: entry.roleName });
  }
  if (companies.length > 0) {
    rows.push({
      key: "companies",
      icon: "building.2",
      value: companies.map((company) => company.name).join("\n"),
    });
  }
  if (talks.length > 0) {
    rows.push({
      key: "talks",
      icon: "mic",
      label: t(talks.length === 1 ? "personTalk" : "personTalks"),
      value: talks.map((talk) => talk.title).join("\n"),
    });
  }
  if (unnamedProject) {
    rows.push({ key: "project", icon: "hammer", value: t("publicProfileShowProject") });
  }
  if (rows.length === 0) return null;
  return (
    <Section>
      {rows.map(({ key, ...row }, index) => (
        <View key={key}>
          {index > 0 ? <Separator inset={PROFILE_ROW_INSET} /> : null}
          <DetailRow {...row} />
        </View>
      ))}
    </Section>
  );
}
