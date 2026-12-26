"use client";
import { OWN_CV_PATH } from "@hackos/shared/guided-profile";
import {
  handleOf,
  SOCIAL_HANDLE_PREFIX,
  savedSocials,
  urlForHandle,
} from "@hackos/shared/social-links";
import { FilePdfIcon } from "@phosphor-icons/react/dist/csr/FilePdf";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useId } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { SwitchRow } from "@/components/common/form-rows";
import { UserAvatar } from "@/components/common/user-avatar";
import { CvViewer } from "@/components/profile/cv-viewer";
import { SOCIAL_ICON, SocialLinks } from "@/components/profile/social-links";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NewTabNote } from "@/components/ui/new-tab-note";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Surface } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  type DirectoryEntry,
  SOCIAL_KINDS,
  SOCIAL_LABEL,
  SOCIALS_MAX,
  type SocialKind,
  type SocialLink,
} from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** A link row while editing; `id` only keys the row. */
export interface EditableLink extends SocialLink {
  id: string;
}

export interface Settings {
  directoryVisible: boolean;
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  showGithub: boolean;
  headline: string;
  locationNote: string;
  bio: string;
  socials: EditableLink[];
  shareCv: boolean;
}

export interface PublicProfile {
  directoryVisible: boolean;
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  /** Missing only in responses from older servers; links stayed visible by default. */
  showGithub?: boolean;
  headline: string | null;
  bio: string | null;
  locationNote: string | null;
  socials: SocialLink[];
  shareCv: boolean;
  /** `application`: taken from the person's application form and locked here (#935). */
  cv: { filename: string; uploadedAt: string; source: "upload" | "application" } | null;
  onboardingCompletedAt?: string | null;
  consentedAt: string | null;
  preview: DirectoryEntry;
}

const HEADLINE_MAX = 80;
const LOCATION_MAX = 60;
export const BIO_MAX = 500;

export function settingsFrom(profile: PublicProfile): Settings {
  return {
    directoryVisible: profile.directoryVisible,
    showSurname: profile.showSurname,
    showPhoto: profile.showPhoto,
    showProject: profile.showProject,
    showGithub: profile.showGithub ?? true,
    headline: profile.headline ?? "",
    locationNote: profile.locationNote ?? "",
    bio: profile.bio ?? "",
    socials: (profile.socials ?? []).map((link, index) => ({ ...link, id: `saved-${index}` })),
    shareCv: profile.shareCv ?? false,
  };
}

/** Everything a save replaces, as the API takes it. */
export function profileBody(settings: Settings) {
  return {
    ...settings,
    headline: settings.headline.trim() || null,
    locationNote: settings.locationNote.trim() || null,
    bio: settings.bio.trim() || null,
    socials: savedSocials(settings.socials),
  };
}

type VisibilityKey = "showSurname" | "showPhoto" | "showProject";

export function ProfileVisibilityFields({
  settings,
  onChange,
  className,
  rows = false,
  participant = true,
  without = [],
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  className: string;
  rows?: boolean;
  participant?: boolean;
  /** What this person does not have, so there is nothing to show or hide. */
  without?: readonly VisibilityKey[];
}) {
  const { t } = useLocale();
  const every: { key: VisibilityKey; label: string }[] = [
    { key: "showPhoto", label: t("networkingShowPhoto") },
    { key: "showSurname", label: t("networkingShowSurname") },
  ];
  if (participant) every.push({ key: "showProject", label: t("publicProfileShowProject") });
  const items = every.filter(({ key }) => !without.includes(key));
  if (items.length === 0) return null;
  if (rows) {
    return (
      <ul className={cn("divide-y divide-border border-y border-border", className)}>
        {items.map(({ key, label }) => (
          <li key={key}>
            <SwitchRow
              plain
              className="min-h-12 py-2"
              label={label}
              checked={settings[key]}
              onCheckedChange={(value) => onChange({ [key]: value })}
            />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={className}>
      {items.map(({ key, label }) => (
        <LeadingSwitch
          key={key}
          checked={settings[key]}
          onChange={(value) => onChange({ [key]: value })}
          label={label}
        />
      ))}
    </div>
  );
}

export function ProfileTextFields({
  settings,
  onChange,
  className,
  github,
  participant = true,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  className: string;
  github?: GithubLink;
  /** Participants are asked what they study; everyone else what they do. */
  participant?: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      <div className={className}>
        <HeadlineField
          participant={participant}
          value={settings.headline}
          onChange={(headline) => onChange({ headline })}
        />
        <TextField
          label={t("publicProfileLocation")}
          max={LOCATION_MAX}
          placeholder={t("publicProfileLocationPlaceholder")}
          value={settings.locationNote}
          onChange={(locationNote) => onChange({ locationNote })}
        />
      </div>
      <BioField value={settings.bio} onChange={(bio) => onChange({ bio })} />
      <LinksEditor
        links={settings.socials}
        onChange={(socials) => onChange({ socials })}
        github={github}
        showGithub={settings.showGithub}
        onShowGithubChange={(showGithub) => onChange({ showGithub })}
      />
    </>
  );
}

export function HeadlineField({
  value,
  onChange,
  participant,
  labelHidden,
}: {
  value: string;
  onChange: (value: string) => void;
  participant: boolean;
  labelHidden?: boolean;
}) {
  const { t } = useLocale();
  return (
    <TextField
      label={t(participant ? "publicProfileHeadline" : "publicProfileHeadlineWork")}
      labelHidden={labelHidden}
      placeholder={t(
        participant ? "publicProfileHeadlinePlaceholder" : "publicProfileHeadlineWorkPlaceholder",
      )}
      max={HEADLINE_MAX}
      value={value}
      onChange={onChange}
    />
  );
}

/** Switch first, for options that sit side by side. */
function LeadingSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Switch id={id} className="mt-0.5" checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="min-w-0">
        {label}
      </Label>
    </div>
  );
}

function TextField({
  label,
  labelHidden = false,
  max,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  /** The page's own title already asks for it. */
  labelHidden?: boolean;
  max: number;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={cn(labelHidden && "sr-only")}>
        {label}
      </Label>
      <Input
        id={id}
        maxLength={max}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function BioField({
  value,
  onChange,
  labelHidden = false,
}: {
  value: string;
  onChange: (value: string) => void;
  labelHidden?: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={cn(labelHidden && "sr-only")}>
        {t("publicProfileBio")}
      </Label>
      <Textarea
        id={id}
        rows={4}
        aria-invalid={overLimit(value, BIO_MAX) || undefined}
        aria-describedby={`${id}-count`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <CharacterCount id={`${id}-count`} value={value} max={BIO_MAX} />
    </div>
  );
}

export interface GithubAccountStatus {
  configured: boolean;
  login: string | null;
}

export interface GithubLink {
  status: GithubAccountStatus | null;
  linking: boolean;
  onLink: () => void;
}

/** GitHub comes from the linked GitHub account, not from a typed address. */
const LINK_KINDS = SOCIAL_KINDS.filter((kind) => kind !== "github");

function GithubAccountRow({
  status,
  showGithub,
  onShowGithubChange,
  linking,
  onLink,
}: {
  status: GithubAccountStatus;
  showGithub: boolean;
  onShowGithubChange: (showGithub: boolean) => void;
  linking: boolean;
  onLink: () => void;
}) {
  const { t } = useLocale();
  const visibilityId = useId();
  const login = status.login;
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-y py-2">
      <SOCIAL_ICON.github aria-hidden="true" className="size-5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">{t("socialGithub")}</p>
        {login && (
          <a
            href={`https://github.com/${login}`}
            target="_blank"
            rel="noopener noreferrer"
            className="relative text-muted-foreground block truncate underline-offset-4 hover:underline"
          >
            @{login}
            <NewTabNote />
          </a>
        )}
      </div>
      {login ? (
        <div className="flex items-center gap-2">
          <Label htmlFor={visibilityId} className="font-normal">
            {t("publicProfileShowGithub")}
          </Label>
          <Switch id={visibilityId} checked={showGithub} onCheckedChange={onShowGithubChange} />
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={linking}
          loading={linking}
          onClick={onLink}
        >
          {t("githubLinkAccount")}
        </Button>
      )}
    </div>
  );
}

/** An empty row to type into; it is never saved while its address is blank. */
export function blankLink(): EditableLink {
  return { id: "blank", kind: nextKind([]), url: "" };
}

export function LinksEditor({
  links,
  onChange,
  maximum = SOCIALS_MAX,
  invalid = [],
  labelHidden = false,
  github,
  showGithub,
  onShowGithubChange,
}: {
  links: EditableLink[];
  onChange: (links: EditableLink[]) => void;
  /** How many this place offers to add; the ones already there stay. */
  maximum?: number;
  /** Rows the server would refuse. */
  invalid?: readonly string[];
  labelHidden?: boolean;
  github?: GithubLink;
  showGithub: boolean;
  onShowGithubChange: (showGithub: boolean) => void;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const replace = (id: string, patch: Partial<SocialLink>) =>
    onChange(links.map((link) => (link.id === id ? { ...link, ...patch } : link)));
  return (
    <fieldset className="min-w-0 space-y-3" aria-labelledby={headingId}>
      <div className={cn("flex items-baseline justify-between gap-3", labelHidden && "sr-only")}>
        <span id={headingId} className="block type-label">
          {t("publicProfileLinks")}
        </span>
        <span className="type-meta tabular-nums">
          {links.length}/{SOCIALS_MAX}
        </span>
      </div>
      {github?.status?.configured && (
        <GithubAccountRow
          status={github.status}
          showGithub={showGithub}
          onShowGithubChange={onShowGithubChange}
          linking={github.linking}
          onLink={github.onLink}
        />
      )}
      {links.length > 0 && (
        <ul className="space-y-2">
          {links.map((link) => {
            const Icon = SOCIAL_ICON[link.kind];
            const error = invalid.includes(link.id) ? `${headingId}-${link.id}` : undefined;
            return (
              <li
                key={link.id}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]"
              >
                <Select
                  value={link.kind}
                  onValueChange={(kind) => replace(link.id, { kind: kind as SocialKind })}
                >
                  <SelectTrigger className="w-full" aria-label={t("publicProfileLinkKind")}>
                    <Icon aria-hidden="true" className="text-muted-foreground size-4" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LINK_KINDS.map((kind) => (
                      <SelectItem key={kind} value={kind}>
                        {t(SOCIAL_LABEL[kind])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {SOCIAL_HANDLE_PREFIX[link.kind] ? (
                  <HandleInput
                    error={error}
                    prefix={SOCIAL_HANDLE_PREFIX[link.kind] as string}
                    url={link.url}
                    label={t("publicProfileLinkUrl")}
                    onChange={(url) => replace(link.id, { url })}
                  />
                ) : (
                  <Input
                    className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1"
                    inputMode="url"
                    autoComplete="url"
                    maxLength={200}
                    placeholder="https://"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error}
                    aria-label={t("publicProfileLinkUrl")}
                    value={link.url}
                    onChange={(e) => replace(link.id, { url: e.target.value })}
                  />
                )}
                <IconButton
                  variant="ghost"
                  label={`${t("publicProfileRemoveLink")}: ${t(SOCIAL_LABEL[link.kind])}`}
                  onClick={() => onChange(links.filter((other) => other.id !== link.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </IconButton>
                {error && (
                  <FieldError id={error} className="col-span-full">
                    {t("networkingLinkInvalid")}
                  </FieldError>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {links.length < maximum && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            onChange([...links, { id: crypto.randomUUID(), kind: nextKind(links), url: "" }])
          }
        >
          <PlusIcon aria-hidden="true" />
          {t("publicProfileAddLink")}
        </Button>
      )}
    </fieldset>
  );
}

function HandleInput({
  prefix,
  url,
  label,
  error,
  onChange,
}: {
  /** The id of the message that says what is wrong. */
  error?: string;
  prefix: string;
  url: string;
  label: string;
  onChange: (url: string) => void;
}) {
  return (
    <div className="col-span-2 row-start-2 flex min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
      <span className="rounded-l-control text-muted-foreground bg-muted inline-flex w-36 shrink-0 items-center border border-r-0 px-3 text-sm">
        {prefix}
      </span>
      <Input
        className="min-w-0 flex-1 rounded-l-none"
        autoComplete="off"
        maxLength={150}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error}
        value={handleOf(url, prefix)}
        onChange={(e) => onChange(urlForHandle(e.target.value, prefix))}
      />
    </div>
  );
}

/** The first kind not used yet, so a new row rarely needs a type change. */
function nextKind(links: EditableLink[]): SocialKind {
  const used = new Set(links.map((link) => link.kind));
  return LINK_KINDS.find((kind) => !used.has(kind)) ?? "other";
}

export function DirectoryCard({ entry }: { entry: DirectoryEntry }) {
  const { t } = useLocale();
  return (
    <Surface as="article" className="flex min-w-0 gap-3">
      <UserAvatar
        userId={entry.userId}
        name={entry.displayName}
        image={entry.photoUrl}
        className="size-10 shrink-0"
        decorative
      />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium wrap-anywhere">{entry.displayName}</p>
        {entry.headline && <p className="text-sm wrap-anywhere">{entry.headline}</p>}
        {entry.projects.map((project) => (
          <p
            key={`${project.kind}-${project.id}`}
            className="text-muted-foreground text-sm wrap-anywhere"
          >
            <span className="sr-only">{t("publicProfileProject")}: </span>
            {project.name}
          </p>
        ))}
        {entry.challenges.length > 0 && (
          <ul aria-label={t("challenges")} className="text-sm">
            {entry.challenges.map((challenge) => (
              <li key={challenge.id} className="wrap-anywhere">
                {challenge.name}
              </li>
            ))}
          </ul>
        )}
        {entry.locationNote && (
          <p className="text-muted-foreground text-sm wrap-anywhere">
            <span className="sr-only">{t("directoryLocation")}: </span>
            {entry.locationNote}
          </p>
        )}
        {entry.helpTopics?.length ? (
          <p className="pt-1 text-sm">{entry.helpTopics.map((topic) => topic.name).join(", ")}</p>
        ) : null}
        {entry.bio && <p className="pt-1 text-sm whitespace-pre-line wrap-anywhere">{entry.bio}</p>}
        {(entry.socials ?? []).length > 0 && <SocialLinks links={entry.socials} className="pt-1" />}
        {entry.cvUrl && (
          <CvViewer
            path={entry.cvUrl}
            name={entry.displayName}
            notFoundTitle={entry.cvUrl === OWN_CV_PATH ? t("noFileUploadedPeriod") : undefined}
            trigger={
              <Button type="button" variant="outline">
                <FilePdfIcon aria-hidden="true" />
                {t("viewCv")}
              </Button>
            }
          />
        )}
      </div>
    </Surface>
  );
}
