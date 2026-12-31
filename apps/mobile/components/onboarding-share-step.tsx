import {
  CARD_FIELDS,
  isListed,
  previewWithDraft,
  SHARE_PARTS,
  shareFacts,
} from "@hackos/shared/guided-profile";
import { invalidSocialIds, savedSocials } from "@hackos/shared/social-links";
import { useState } from "react";
import { View } from "react-native";
import { Section, Separator } from "@/components/native-ui";
import {
  ChoiceCard,
  Dock,
  Failure,
  GuidePage,
  type Point,
  PointList,
  StepLoading,
  useDecide,
  useGuide,
  Why,
} from "@/components/onboarding-frame";
import { SectionTitle } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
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
import { apiFetch } from "@/lib/api";
import type { DirectoryEntry } from "@/lib/directory";
import type { MyHelperProfile } from "@/lib/help-desk";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import {
  BIO_MAX,
  draftFromProfile,
  fetchNetworkingProfile,
  HEADLINE_MAX,
  type NetworkingDraft,
  type NetworkingProfile,
  saveNetworkingProfile,
} from "@/lib/networking-profile";
import { attendsAsParticipant } from "@/lib/onboarding-journey";
import { iconForRole } from "@/lib/role-filters";
import { useGuidedProfile } from "@/lib/use-guided-profile";
import { useKeyboardOpen } from "@/lib/use-keyboard-open";
import { useLinkedAccounts } from "@/lib/use-linked-accounts";
import type { PublicProfilePhoto } from "@/lib/use-profile-photo";
import { space } from "@/theme";

const AVATAR_SIZE = 88;

const FACT_ICON = {
  contacts: "person.2",
  screens: "tv",
  gallery: "hammer",
  listed: "person.crop.circle",
  off: "eye.slash",
} as const;

/** H55: what sharing publishes, in both steps that can do it. */
export const factPoints = (facts: Parameters<typeof shareFacts>[0]): Point[] =>
  shareFacts(facts).map(({ id, title, body }) => ({ icon: FACT_ICON[id], title, body }));

interface Stored extends NetworkingProfile {
  /** H61, H63: teams see the whole profile at the help desk, even one that is not shared. */
  onHelpDesk: boolean;
}

async function readStored(): Promise<Stored> {
  const [networking, helper] = await Promise.all([
    fetchNetworkingProfile(),
    apiFetch<MyHelperProfile>("/api/me/helper-profile"),
  ]);
  return { ...networking, onHelpDesk: helper.eligible && helper.published };
}

const isSeen = ({ directoryVisible, onHelpDesk }: Stored) => directoryVisible || onHelpDesk;

const saveAnswer = async (stored: Stored, change: Partial<NetworkingDraft>): Promise<Stored> => ({
  ...(await saveHidden(stored, change)),
  onHelpDesk: stored.onHelpDesk,
});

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

/** H55: the public profile while the journey fills it in. */
export function useShareProfile() {
  const { me } = useMeContext();
  const profile = useGuidedProfile<Stored, NetworkingDraft>({
    read: readStored,
    isPublic: isSeen,
    audience: ({ directoryVisible, onHelpDesk }) => [directoryVisible, onHelpDesk],
    draftOf: draftFromProfile,
    save: saveAnswer,
    comparable: withoutLinkIds,
  });
  const [invalidLinks, setInvalidLinks] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const { stored, draft } = profile;
  return {
    ...profile,
    invalidLinks,
    setInvalidLinks,
    photoBusy,
    setPhotoBusy,
    entry: stored && draft && previewWithDraft(stored, draft, me),
    keep: () => profile.keep(CARD_FIELDS),
    /** Whether the page can go on, with its wrong links marked when it cannot. */
    check: () => {
      const invalid = invalidSocialIds(draft?.socials ?? []);
      setInvalidLinks(invalid);
      return invalid.length === 0;
    },
    /** Saves the card as this edition's answer, over what the server holds `now`. */
    answer: (now: Stored, directoryVisible: boolean) =>
      saveNetworkingProfile(
        {
          ...draftFromProfile(now),
          ...Object.fromEntries(CARD_FIELDS.map((field) => [field, draft?.[field]])),
          directoryVisible,
        },
        undefined,
        true,
      ),
  };
}

type ShareProfile = ReturnType<typeof useShareProfile>;

/** H55: why somebody would share, in both steps that ask it. */
export const sharePoints = (participant: boolean, listed: boolean): Point[] => [
  {
    icon: "person.2",
    title: "shareWhyScanTitle",
    body: participant ? "shareWhyScanBody" : "shareWhyScanBodyGuest",
  },
  {
    icon: "eye",
    title: "shareWhySeenTitle",
    body: listed ? "shareWhySeenBodyListed" : "shareWhySeenBody",
  },
];

/** H55: everything about the public profile on one page, under the card it draws. */
export function CardFields({ share }: { share: ShareProfile }) {
  const { t } = useLocale();
  const { stored, draft, entry, patch, isPublic } = share;
  if (!stored || !draft || !entry) return null;
  return (
    <>
      <SharedCard
        entry={entry}
        // The photo is saved apart, so it would show at once where the stored one does.
        photo={
          isPublic && stored.showPhoto
            ? undefined
            : {
                savesSwitch: true,
                onShown: () => patch({ showPhoto: true }),
                onBusyChange: share.setPhotoBusy,
              }
        }
        short
      />
      <NameSwitches entry={entry} draft={draft} onChange={patch} />
      <Section>
        <ProfileFieldRow
          icon="briefcase"
          name={t("publicProfileHeadlineWork")}
          value={draft.headline}
          maxLength={HEADLINE_MAX}
          onChangeText={(headline) => patch({ headline })}
        />
        <Separator inset={PROFILE_ROW_INSET} />
        <ProfileFieldRow
          icon="text.alignleft"
          name={t("networkingBio")}
          prompt={t("networkingBioPrompt")}
          value={draft.bio}
          maxLength={BIO_MAX}
          onChangeText={(bio) => patch({ bio })}
          paragraphs
        />
      </Section>
      <LinkFields
        draft={draft}
        invalid={share.invalidLinks}
        // The account link is saved apart, so it would show at once on a profile others see.
        withAccounts={!isPublic}
        onChange={(change) => {
          share.setInvalidLinks([]);
          patch(change);
        }}
      />
    </>
  );
}

/** The card as others will see it, before the button that shares it. */
export function CardPreview({ share }: { share: ShareProfile }) {
  const { stored, draft, entry } = share;
  if (!stored || !draft || !entry) return null;
  return (
    <>
      <SharedCard entry={entry} />
      <PreviewDetails
        entry={entry}
        // While it is hidden the server does not name it, so the card cannot either.
        unnamedProject={draft.showProject && !stored.showProject}
      />
    </>
  );
}

/**
 * H55: consent is only the last page's button: until then nothing is shared, and somebody who
 * already shares keeps showing what they had.
 */
export function NetworkingStep({ onDone }: { onDone: () => void }) {
  const { t } = useLocale();
  const { me } = useMeContext();
  const decide = useDecide("networking", onDone);
  const guide = useGuide("networking", SHARE_PARTS);
  const share = useShareProfile();
  const [choice, setChoice] = useState<"guide" | "leave" | null>(null);
  const { stored } = share;
  const { part } = guide;
  if (!stored || !part) {
    return (
      <StepLoading
        error={share.error}
        onRetry={() => void share.retry()}
        later={share.error ? decide.exit : undefined}
      />
    );
  }
  const shared = stored.directoryVisible;
  const teamsOnly = share.isPublic && !shared;
  const participant = attendsAsParticipant(me);
  const listed = isListed(stored.preview);

  async function leaveAsItIs() {
    const now = await share.recheck();
    if (!now) {
      setChoice(null);
      return false;
    }
    if (!shared) await saveHidden(now, {}, true);
    await decide.record(shared ? "complete" : "decline");
    guide.forget();
  }

  async function publish() {
    const now = await share.recheck();
    if (!now) return false;
    await share.answer(now, true);
    await decide.record("complete");
    guide.forget();
  }

  if (part === "ask") {
    return (
      <Why
        key={part}
        title={t(shared ? "shareAskTitleShared" : "shareAskTitle")}
        points={[
          ...sharePoints(participant, listed),
          { icon: "sparkles", title: "shareWhyRememberTitle", body: "shareWhyRememberBody" },
        ]}
        choices={
          <>
            <ChoiceCard
              label={t(shared ? "guideReview" : "shareYes")}
              consequence={t(
                shared
                  ? "guideReviewEffect"
                  : teamsOnly
                    ? "shareYesEffectHelpDesk"
                    : "shareYesEffect",
              )}
              selected={choice === "guide"}
              disabled={decide.busy}
              onPress={() => setChoice("guide")}
            />
            <ChoiceCard
              label={t(shared ? "guideKeep" : "shareNo")}
              consequence={t(
                shared ? "shareKeepEffect" : teamsOnly ? "shareNoEffectHelpDesk" : "shareNoEffect",
              )}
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

  const page = { guide, error: decide.error, later: decide.exitAfter(share.keep) };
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
          // Before the card, which the page before has shown already: this is what the button accepts.
          <>
            <PointList points={factPoints({ participant, listed })} />
            <SectionTitle>{t("sharePreviewTitle")}</SectionTitle>
          </>
        )}
        <CardPreview share={share} />
      </GuidePage>
    );
  }

  return (
    <GuidePage
      key={part}
      {...page}
      title="shareNameTitle"
      primary={{
        label: t("onboardingContinue"),
        busy: decide.busy || share.photoBusy,
        onPress: () => {
          if (share.check()) void decide.run(share.keep, guide.next);
        },
      }}
    >
      <CardFields share={share} />
    </GuidePage>
  );
}

/** The card others will open, filling up as it is written. `short` leaves out what is not asked. */
function SharedCard({
  entry,
  photo,
  short = false,
}: {
  entry: DirectoryEntry;
  /** Lets the person change their photo here. */
  photo?: PublicProfilePhoto;
  short?: boolean;
}) {
  const { me } = useMeContext();
  const typing = useKeyboardOpen();
  if (short && typing) return null;
  return (
    // A link or a project opened from here would leave the question unanswered.
    <View pointerEvents={photo ? "auto" : "none"} style={{ gap: space.lg }}>
      <ProfileCard
        data={short ? { ...entry, projects: [], challenges: [], helpTopics: [] } : entry}
        avatar={
          <View style={{ height: AVATAR_SIZE, width: AVATAR_SIZE }}>
            <PersonAvatar
              testID="share-avatar"
              userId={me?.id}
              name={entry.displayName}
              uri={entry.photoUrl}
              size={AVATAR_SIZE}
            />
            {photo ? (
              // Over what others see, the menu still knows a hidden photo.
              <View style={{ position: "absolute" }}>
                <ProfilePhotoMenu
                  bare
                  userId={me?.id}
                  name={entry.displayName}
                  image={me?.image}
                  size={AVATAR_SIZE}
                  publicProfile={photo}
                />
              </View>
            ) : null}
          </View>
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
      field: "showPhoto",
      icon: "photo",
      label: "networkingShowPhoto",
      offered: Boolean(me?.image),
    },
    {
      field: "showSurname",
      icon: "person",
      label: "networkingShowSurname",
      offered: Boolean(me?.surname),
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

function LinkFields({
  draft,
  invalid,
  withAccounts,
  onChange,
}: {
  draft: NetworkingDraft;
  invalid: string[];
  withAccounts: boolean;
  onChange: (change: Partial<NetworkingDraft>) => void;
}) {
  const linked = useLinkedAccounts({
    onDiscordChanged: () => onChange({ showDiscord: false }),
  });
  return (
    <>
      {withAccounts && linked.error ? (
        <RequestFeedback error={linked.error} onRetry={linked.retry} />
      ) : null}
      <SocialLinksEditor
        links={draft.socials}
        invalid={invalid}
        maximum={1}
        accounts={withAccounts ? linked.accounts : []}
        shown={draft}
        onShown={onChange}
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
