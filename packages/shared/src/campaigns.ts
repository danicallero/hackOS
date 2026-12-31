import type { BrandColors } from "@hackos/shared/brand-colors";
import type {
  CampaignAudience,
  CampaignAudienceEdition,
  CampaignAudienceLeftOutReason,
} from "@hackos/shared/campaign-audience";
import type { CampaignDesign } from "@hackos/shared/campaign-design";
import type { CampaignFormatId, CampaignRenderOutput } from "@hackos/shared/campaign-render";
import type { CampaignInputProblem } from "@hackos/shared/campaign-templates";
import type { EmailContentFormat, EmailContentWarning } from "@hackos/shared/email-content";
import type { ErrorReason } from "@hackos/shared/error-reasons";
import { LANGS, type Language } from "@hackos/shared/locale";

/** #1420: the campaign contract shared by the API and the web. */
export const CAMPAIGN_STATUSES = ["active", "archived"] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_NAME_MAX_LENGTH = 120;
export const CAMPAIGN_OBJECTIVE_MAX_LENGTH = 2000;
/** What is stored of a text, wider than what any template draws. */
export const CAMPAIGN_PIECE_TEXT_MAX_LENGTH = 2000;

/** The templates hackOS brings. The edition gets its own copy, to change it as it likes. */
export const CAMPAIGN_STARTERS = ["new_year"] as const;
export type CampaignStarter = (typeof CAMPAIGN_STARTERS)[number];

export interface CampaignStarterState {
  starter: CampaignStarter;
  /** The template the edition already made from it. */
  campaignId: number | null;
}

export interface Campaign {
  id: number;
  name: string;
  objective: string | null;
  status: CampaignStatus;
  /** It never goes out: using it copies all it has to a new campaign. */
  isTemplate: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Null once the account is removed (H54). */
export interface CampaignAuthor {
  name: string | null;
  surname: string | null;
}

/** What a campaign has, to tell one from another in a list. Canceled and archived things do not count. */
export interface CampaignSummary extends Campaign {
  emails: number;
  posts: number;
  pieces: number;
  /** The next thing that goes out by itself. */
  nextOutAt: string | null;
}

export interface CampaignPage {
  items: CampaignSummary[];
  total: number;
}

/**
 * What one language of a piece gives to its template, by name. The names a template takes are
 * the template's business; an image is the id of a campaign asset.
 */
export interface CampaignPieceVariant {
  fields: Record<string, string>;
  images: Record<string, number>;
  /** #2207: ids of the companies to draw, from Empresas. Without it, what the template says. */
  companies?: number[];
}

/** #2207: a company of the edition whose logo a piece can take. */
export interface CampaignCompany {
  enterpriseId: number;
  name: string;
  kind: "sponsor" | "collaborator";
  logoUrl: string | null;
  /** The normal one when the company has no other. */
  logoNegativeUrl: string | null;
  /** False while it is hidden (H45): only its author's choice puts it in a piece. */
  isPublic: boolean;
}

/** #2207: a company whose logo stops a piece from being drawn. */
export interface CampaignCompanyProblem {
  id: number;
  name: string;
  /** `unreadable`: it is not a file hackOS keeps, or not a drawing it can open safely. */
  reason: "missing" | "unreadable";
}

export type CampaignPieceContent = Partial<Record<Language, CampaignPieceVariant>>;

/** Names another language of the same content has and this one lacks. */
export interface CampaignPieceGaps {
  fields: string[];
  images: string[];
}

export interface CampaignPiece {
  id: number;
  campaignId: number;
  name: string;
  templateId: string;
  status: CampaignStatus;
  latestVersion: number;
  /** Languages of the latest version. */
  languages: Language[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPiecePage {
  items: CampaignPiece[];
  total: number;
}

export interface CampaignPieceVersionSummary {
  number: number;
  template: { id: string; version: number };
  languages: Language[];
  author: CampaignAuthor | null;
  createdAt: string;
}

export interface CampaignPieceVersionPage {
  items: CampaignPieceVersionSummary[];
  total: number;
}

export interface CampaignPieceVersion extends CampaignPieceVersionSummary {
  content: CampaignPieceContent;
  /** Only in a piece of the `design` template: where its layers go, the same in every language. */
  design?: CampaignDesign;
  missing: Partial<Record<Language, CampaignPieceGaps>>;
}

/** A piece of a campaign template, to start another one from it. */
export interface CampaignTemplatePiece extends CampaignPiece {
  campaign: { id: number; name: string };
}

export interface CampaignTemplatePiecePage {
  items: CampaignTemplatePiece[];
  total: number;
}

/** What the drawings of an edition look like to whoever lays out a piece with them (#2138). */
export interface CampaignBrandResources {
  /** The slots with a file, and its SHA-256. */
  files: { slot: string; sha256: string }[];
  /** The ones the edition has chosen; the rest are the ones of hackOS. */
  colors: BrandColors;
}

/** A piece with its latest version. */
export interface CampaignPieceDetail extends CampaignPiece {
  version: CampaignPieceVersion;
}

/** Images keep the limit of every other upload, `UPLOAD_MAX_MB`. */
export const CAMPAIGN_VIDEO_MAX_MB = 100;

/** What one ZIP of a campaign's files can carry. */
export const CAMPAIGN_DOWNLOAD_MAX_FILES = 50;
export const CAMPAIGN_DOWNLOAD_MAX_MB = 500;

export const CAMPAIGN_ASSET_ORIGINS = ["uploaded", "generated"] as const;
export const CAMPAIGN_ASSET_KINDS = ["image", "video"] as const;

/** The render a generated file comes from. */
export interface CampaignAssetSource {
  pieceId: number;
  pieceName: string;
  version: number;
  language: Language;
  format: CampaignFormatId;
}

export interface CampaignAsset {
  id: number;
  campaignId: number;
  /** Made outside hackOS and uploaded, or rendered from a piece. */
  origin: (typeof CAMPAIGN_ASSET_ORIGINS)[number];
  /** Null for an uploaded file. */
  madeFrom: CampaignAssetSource | null;
  kind: (typeof CAMPAIGN_ASSET_KINDS)[number];
  mimeType: string;
  sizeBytes: number;
  /** In pixels, as it is seen: a turned photo or video has them already swapped. */
  width: number;
  height: number;
  /** Null for an image. */
  durationMs: number | null;
  sha256: string;
  /** H54: only on an upload that may say where it was taken: no delivery can send it. */
  mayCarryLocation?: true;
  fileName: string;
  status: CampaignStatus;
  author: CampaignAuthor | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignAssetPage {
  items: CampaignAsset[];
  total: number;
}

/** `queued` and `running` are pending; the other three are final. */
export const CAMPAIGN_RENDER_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "canceled",
] as const;

export type CampaignRenderStatus = (typeof CAMPAIGN_RENDER_STATUSES)[number];

/** Renders one person can have pending at the same time; everything of one version is 42. */
export const CAMPAIGN_RENDER_MAX_PENDING = 84;

/** One file of one version of a piece, from the moment it is asked for. */
export interface CampaignRender {
  id: number;
  campaignId: number;
  pieceId: number;
  /** The version it is made from. */
  version: number;
  template: { id: string; version: number };
  language: Language;
  format: CampaignFormatId;
  output: CampaignRenderOutput;
  status: CampaignRenderStatus;
  /** From 0 to 100. */
  progress: number;
  /**
   * A reason of `ERROR_REASONS`, with its `apiError_` copy: why it failed or was canceled, or
   * what a queued one is waiting for. Null when there is nothing to say.
   */
  error: string | null;
  /** The generated file; null until there is one, or once it is deleted. */
  assetId: number | null;
  /** Who asked for it. */
  author: CampaignAuthor | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface CampaignRenderPage {
  items: CampaignRender[];
  total: number;
}

/** What `EVENTS.CAMPAIGN_RENDER_CHANGED` carries: never text or names. */
export interface CampaignRenderChange {
  campaignId: number;
  renders: Pick<CampaignRender, "id" | "pieceId" | "status" | "progress" | "error" | "assetId">[];
}

/** Where a delivery goes. Each kind adds its own content and destination to the same record. */
export const CAMPAIGN_DELIVERY_KINDS = ["email", "social"] as const;

export type CampaignDeliveryKind = (typeof CAMPAIGN_DELIVERY_KINDS)[number];

/** What a new email can be written from. `place_reminder` asks people to give back a place (H15). */
export const CAMPAIGN_EMAIL_STARTS = ["place_reminder"] as const;
export type CampaignEmailStart = (typeof CAMPAIGN_EMAIL_STARTS)[number];

/** Whether it may go out, never whether it has: scheduling and sending are other records. */
export const CAMPAIGN_DELIVERY_STATUSES = ["draft", "approved", "canceled"] as const;

export type CampaignDeliveryStatus = (typeof CAMPAIGN_DELIVERY_STATUSES)[number];

/** The longest carousel a social network takes. */
export const CAMPAIGN_DELIVERY_MAX_ITEMS = 20;

export interface CampaignDelivery {
  id: number;
  campaignId: number;
  kind: CampaignDeliveryKind;
  name: string;
  status: CampaignDeliveryStatus;
  /** Raised by every change. Editing and approving say which one they saw. */
  revision: number;
  author: CampaignAuthor | null;
  /** Null unless it is approved; `by` is null once that account is removed (H54). */
  approval: {
    by: CampaignAuthor | null;
    at: string;
    /** The approver confirmed it goes out although it tells a result that was not public (H60). */
    unpublishedResult: boolean;
    /** The approver confirmed it goes out although it shows a company that was hidden (H45). */
    hiddenCompany: boolean;
  } | null;
  /** Null until its send starts. From then on the delivery does not change any more. */
  send: Pick<CampaignSend, "status" | "startedAt"> | null;
  createdAt: string;
  updatedAt: string;
  /** The day somebody means it to go out, `YYYY-MM-DD` on the event's clock. It sends nothing. */
  plannedOn: string | null;
  /** The last time somebody scheduled it, whatever came of it. Null when nobody did. */
  scheduledSend: CampaignScheduledSend | null;
  /** Only in a social delivery: its last attempt to publish. Null when there was none. */
  publication?: Pick<CampaignPublication, "revision" | "status" | "schedule"> | null;
}

/** When something goes out: an instant, and the zone whose clock the person was looking at. */
export interface CampaignSchedule {
  /** ISO 8601 in UTC. */
  at: string;
  /** IANA name, such as `Europe/Madrid`. */
  timeZone: string;
}

export const CAMPAIGN_SCHEDULE_MAX_DAYS = 90;

/** Later than this after its time, an email does not go out until a person says so. */
export const CAMPAIGN_SCHEDULE_WINDOW_MINUTES = 15;

/** Whether its time came, never how the send goes: that is `CampaignSend`. */
export type CampaignScheduledSendStatus = "scheduled" | "started" | "failed" | "canceled";

/** H52, #1420: an email that goes out by itself. */
export interface CampaignScheduledSend {
  id: number;
  /** The approved one it belongs to. */
  revision: number;
  status: CampaignScheduledSendStatus;
  schedule: CampaignSchedule;
  /**
   * A reason of `ERROR_REASONS`, with its `apiError_` copy: why it failed, or why it was canceled
   * when nobody canceled it on purpose.
   */
  error: string | null;
  /** Who chose this time. Null once that account is removed (H54). */
  author: CampaignAuthor | null;
  createdAt: string;
  /** When it started, failed or was canceled. */
  finishedAt: string | null;
}

/** In a handful of people half is one or two, and that many come and go any day. */
const AUDIENCE_USUAL_CHANGE = 5;

/**
 * Whether so many people is no longer what somebody confirmed when they scheduled an email. People
 * come and go every day, so only nobody at all or a change of over a half counts.
 */
export function isCampaignAudienceSurprise(confirmed: number, now: number): boolean {
  return now === 0 || Math.abs(now - confirmed) > Math.max(AUDIENCE_USUAL_CHANGE, confirmed / 2);
}

export interface CampaignDeliveryPage {
  items: CampaignDelivery[];
  total: number;
}

/** A delivery seen from outside its campaign, to plan all of them together. */
export interface CampaignOutgoing extends CampaignDelivery {
  campaign: Pick<Campaign, "id" | "name">;
  /** Only in a social delivery whose channel is chosen. */
  network: CampaignNetwork | null;
  /** When it goes out or went out; null while nobody chose a time. */
  outAt: string | null;
}

export interface CampaignOutgoingPage {
  items: CampaignOutgoing[];
  total: number;
}

/** One exact file. Rendering or editing its piece later makes other files and versions. */
export interface CampaignDeliveryItem {
  asset: CampaignAsset;
  /** What it was rendered from; null for an uploaded file. */
  source: {
    pieceId: number;
    pieceName: string;
    pieceStatus: CampaignStatus;
    version: number;
    language: Language;
    format: CampaignFormatId;
  } | null;
  /** Only in a social delivery: what the file shows, for whoever cannot see it. */
  altText?: string;
}

/** #1420: what a social delivery says and where. Its files are the delivery's, in order. */
export interface CampaignPost {
  /** As it was when it was chosen; `problems` says if it is not connected now. */
  channel: Pick<CampaignChannel, "id" | "network" | "name">;
  placement: CampaignPlacement;
  /** Of the text and the alternative texts. */
  language: Language;
  /** Can be blank: a draft, or a post with only files. */
  text: string;
  /** Always there in a forum, and only there. */
  thread?: CampaignThread;
  /**
   * Left out for nobody. In Discord, who gets a notification, named after the text. On LinkedIn, the
   * accounts that the text names as `@` and their name.
   */
  mentions?: CampaignMention[];
}

/** Everybody who can read the channel, or only who is online. */
export const CAMPAIGN_MENTIONS_OF_ALL = ["everyone", "here"] as const;

export interface CampaignMention {
  kind: "all" | "role" | "person" | "company" | "member";
  /** Of `all`, one of `CAMPAIGN_MENTIONS_OF_ALL`. Of a company or a member, its URN on LinkedIn. */
  id: string;
  /** As it was when it was chosen. */
  name: string;
}

export const CAMPAIGN_MAX_MENTIONS = 10;

/** Somebody in the edition's Discord server. */
export interface DiscordPerson {
  id: string;
  name: string;
  username: string;
}

/** What a post in a forum has besides the text. */
export interface CampaignThread {
  /** Can be blank in a draft. */
  title: string;
  /** With their names as they were when they were chosen. */
  tags: CampaignForumTag[];
}

export interface CampaignForumTag {
  id: string;
  name: string;
}

export const CAMPAIGN_THREAD_TITLE_MAX_LENGTH = 100;
/** The most a forum of Discord has, so a draft can hold any choice. */
export const CAMPAIGN_FORUM_MAX_TAGS = 20;

/** What stops a delivery from being approved, or from going out once approved. */
export interface CampaignDeliveryProblem {
  /** Null when it is about the whole delivery or one language of its email. */
  assetId: number | null;
  /** Only when it is about one language of the email. */
  language?: Language;
  reason: /** It has nothing to send. */
    | "empty"
    | "file_archived"
    | "piece_archived"
    /** A rendered file whose version is not known any more, so nobody can tell what it shows. */
    | "source_unknown"
    /** It shows a name its owner does not share (H18). */
    | "name_not_public"
    /** It tells a result that is not public, and no approval confirmed that (H60). */
    | "result_not_public"
    /** It shows a company that is hidden, and no approval confirmed that (H45). */
    | "company_not_public"
    /** A file that some mail clients cannot show: an email takes PNG and JPEG images. */
    | "unsupported_in_email"
    | "subject_missing"
    | "body_missing"
    /** The body cannot be read as its format; the preview says why. */
    | "body_invalid"
    /** The body shows an image that is not a file of this delivery. */
    | "image_not_attached"
    /** The body has an image without a description, which the email leaves out. */
    | "image_without_alt"
    /** An email has to say who it is for. */
    | "audience_missing"
    /** Its audience names a form or role that is gone. */
    | "audience_unavailable"
    /** An uploaded file that may say where it was taken (H54): uploading it again may clean it. */
    | "may_carry_location"
    /** The rest are only for a post on a social network. */
    | "channel_not_chosen"
    /** It is not at the provider any more. */
    | "channel_missing"
    /** Someone has to connect it again at the provider. */
    | "channel_disconnected"
    | "placement_not_supported"
    | "text_too_long"
    /** A company it needs has not approved it (#2207). */
    | "company_review_pending"
    /** The placement would drop the text without a word. */
    | "text_not_shown"
    | "file_missing"
    | "too_many_files"
    /** The network takes a video only without other files. */
    | "video_not_alone"
    /** A lone video in an Instagram feed is always a reel. */
    | "video_needs_reel"
    | "reel_needs_video"
    | "type_not_supported"
    | "file_too_heavy"
    /** Each one fits, but not all of them together. */
    | "files_too_heavy"
    | "dimensions_not_supported"
    | "proportions_not_supported"
    | "duration_not_supported"
    | "alt_text_not_supported"
    /** The rest are only for a forum. */
    | "title_missing"
    | "too_many_tags"
    /** The forum takes no post without a tag. */
    | "tag_missing"
    /** The forum does not have one of the tags any more. */
    | "tag_unavailable"
    /** One of the roles to notify is gone, or the bot may not notify it or everybody there. */
    | "mention_unavailable";
}

export const CAMPAIGN_EMAIL_SUBJECT_MAX_LENGTH = 150;
export const CAMPAIGN_EMAIL_PREHEADER_MAX_LENGTH = 200;

/** H52, #1420: what an email says in one language. A draft can have a blank subject or body. */
export interface CampaignEmailContent {
  subject: string;
  /** The line an inbox shows after the subject; null for the start of the text. */
  preheader: string | null;
  format: EmailContentFormat;
  /** As it was written. An image is `asset:<id>`, a file of the delivery, never an address. */
  body: string;
}

export type CampaignEmail = Partial<Record<Language, CampaignEmailContent>>;

/**
 * H50, H52: the language a person gets the whole email in: their own, or else English, Spanish or
 * Galician, the first that exists. Null when there is none.
 */
export function campaignEmailLanguage(email: CampaignEmail, wanted: Language): Language | null {
  return ([wanted, "en", "es", "gl"] as const).find((language) => email[language]) ?? null;
}

/** What a person would receive, before what is only theirs. */
export interface CampaignEmailPreview {
  /** Another one than the asked for when the email does not have it. */
  language: Language;
  subject: string;
  /** A whole page. Show it only in a sandboxed frame. */
  html: string;
  text: string;
  warnings: EmailContentWarning[];
  /**
   * The images the body can show. Each `url` only works once the delivery is approved: until then,
   * read the file from its own route and put it where `html` has the `url`.
   */
  images: { assetId: number; url: string }[];
}

export const CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS = 5;
/** Of one language, together: mail services refuse heavier messages. */
export const CAMPAIGN_EMAIL_TEST_IMAGES_MAX_MB = 10;

export interface CampaignEmailTest {
  /** The one that was checked. A later save is what goes out if it comes before the message. */
  revision: number;
  /** Queued, one per person and language. Not delivered yet. */
  messages: number;
}

/** `finished` means nobody is waiting, not that everyone received it. */
export const CAMPAIGN_SEND_STATUSES = ["sending", "stopped", "finished"] as const;

export type CampaignSendStatus = (typeof CAMPAIGN_SEND_STATUSES)[number];

/** Somebody asked for it, or what the email needs to go out was gone. */
export const CAMPAIGN_SEND_STOP_REASONS = [
  "requested",
  "campaign_archived",
  "edition_closed",
  /** A file of the email shows something that is not public any more (H18, H60). */
  "not_public",
] as const;

export type CampaignSendStopReason = (typeof CAMPAIGN_SEND_STOP_REASONS)[number];

/** `stopped` is for whoever was still waiting when the send was stopped. */
export type CampaignSendLeftOutReason = CampaignAudienceLeftOutReason | "stopped";

/**
 * What the mail service reported about messages it took. Each person counts once, with the most
 * serious thing: somebody who got it and then complained is only in `complained`.
 */
export interface CampaignSendResults {
  delivered: number;
  /** It stopped trying: a full mailbox, for example. */
  bouncedTemporary: number;
  /** No promotional email goes to that address again. */
  bouncedPermanent: number;
  /** It took the message and then refused to deliver it. */
  rejected: number;
  /** They no longer get promotional email. */
  complained: number;
  /** It will report on them and has not said anything yet. */
  unreported: number;
}

/** H52, #1420: where a send is. The people it started with are the sum of the four counts. */
export interface CampaignSend {
  /** The approved one that goes out. */
  revision: number;
  status: CampaignSendStatus;
  stopReason: CampaignSendStopReason | null;
  /** Whoever pressed send, or scheduled it. Null once the account is removed (H54). */
  startedBy: CampaignAuthor | null;
  startedAt: string;
  stoppedAt: string | null;
  waiting: number;
  /** The mail service took the message. Only `results` says whether it arrived. */
  accepted: number;
  /** The mail service never answered, so it may have it. It is not sent again. */
  unconfirmed: number;
  failed: number;
  /**
   * About people in `accepted`. Null, no evidence at all: the mail service does not report, or
   * did not when this was sent. It never means zero.
   */
  results: CampaignSendResults | null;
  /** The whole audience: people left out from the start and people left out on the way. */
  leftOut: Partial<Record<CampaignSendLeftOutReason, number>>;
}

/** Who would receive the email if it was sent now. */
export interface CampaignRecipientPage {
  items: { name: string | null; surname: string | null; language: Language }[];
  /** Exact: what starting the send has to confirm. */
  total: number;
  leftOut: Record<CampaignAudienceLeftOutReason, number>;
  /** The editions its groups read, newest first. Empty when everyone was chosen by hand (#2139). */
  editions: CampaignAudienceEdition[];
}

export const CAMPAIGN_COMPANY_REVIEW_STATUSES = [
  "pending",
  "approved",
  "changes_requested",
] as const;
export type CampaignCompanyReviewStatus = (typeof CAMPAIGN_COMPANY_REVIEW_STATUSES)[number];
export const CAMPAIGN_COMPANY_REVIEW_COMMENT_MAX_LENGTH = 1000;

/** #2207: what a company says about a post before it goes out. */
export interface CampaignCompanyReview {
  enterpriseId: number;
  name: string;
  status: CampaignCompanyReviewStatus;
  /** What to change. Only when it asked for changes. */
  comment: string | null;
  requestedAt: string;
  decidedAt: string | null;
  /** Null until somebody answers, and once their account is removed (H54). */
  decidedBy: CampaignAuthor | null;
}

/** #2207: the same post as its company sees it, without anything of the campaign it is in. */
export interface CompanyPostReview
  extends Omit<CampaignCompanyReview, "enterpriseId" | "name">,
    Pick<CampaignDelivery, "revision" | "plannedOn"> {
  deliveryId: number;
  post: CampaignPost;
  files: (Pick<CampaignAsset, "id" | "kind" | "width" | "height" | "fileName"> & {
    altText: string | null;
  })[];
}

export interface CompanyPostReviewList {
  items: CompanyPostReview[];
  /** Only its representatives answer; whoever manages the companies reads. */
  canDecide: boolean;
}

export interface CampaignDeliveryDetail extends CampaignDelivery {
  /** In the order they go out. */
  items: CampaignDeliveryItem[];
  /** Only in an email: its content by language. */
  email?: CampaignEmail;
  /** Only in an email: who it is for, or null while nobody chose. */
  audience?: CampaignAudience | null;
  /** Only in a social delivery, once it has a channel. */
  post?: CampaignPost;
  /** Only in a social delivery: the last attempt, whole. */
  publication?: CampaignPublication | null;
  /** Only in a social delivery: the companies whose approval it needs. */
  companyReviews?: CampaignCompanyReview[];
  /** As of now, approved or not: an approved delivery with problems cannot go out. */
  problems: CampaignDeliveryProblem[];
}

/** When something goes out: an instant, and the zone whose clock the person was looking at. */
export interface CampaignSchedule {
  /** ISO 8601 in UTC. */
  at: string;
  /** IANA name, such as `Europe/Madrid`. */
  timeZone: string;
}

/** docs/features/campaigns/social-provider.md § States. `accepted` is not published yet. */
export const CAMPAIGN_PUBLICATION_STATUSES = [
  "scheduled",
  "publishing",
  "accepted",
  "published",
  "failed",
  "unknown",
  "canceled",
] as const;

export type CampaignPublicationStatus = (typeof CAMPAIGN_PUBLICATION_STATUSES)[number];

/** Later than this after its time, a post does not go out until a person says so. */
export const CAMPAIGN_PUBLICATION_WINDOW_MINUTES = 15;

/** What can happen to whoever publishes again a post that is in doubt. */
export const CAMPAIGN_PUBLICATION_RISKS = [
  /** The provider has it and can still publish it by itself. */
  "held_by_provider",
  /** Nobody knows if it got there: it may be out already. */
  "may_be_published",
] as const;

export type CampaignPublicationRisk = (typeof CAMPAIGN_PUBLICATION_RISKS)[number];

/** Exactly what was sent, kept even if the delivery changes after a failure. */
export interface CampaignPublishedContent extends CampaignPost {
  files: {
    assetId: number;
    sha256: string;
    mimeType: string;
    sizeBytes: number;
    altText?: string;
  }[];
}

/** One attempt to publish a delivery. A delivery never has two that may be out. */
export interface CampaignPublication {
  id: number;
  deliveryId: number;
  /** The approved revision it belongs to. */
  revision: number;
  status: CampaignPublicationStatus;
  /** Null when it was asked to go out at once. */
  schedule: CampaignSchedule | null;
  /**
   * A reason of `ERROR_REASONS`, with its `apiError_` copy: why it failed or was canceled, or
   * what a scheduled one is waiting for.
   */
  error: string | null;
  /** The provider's own words about a failure. May quote the post. */
  providerReason: string | null;
  /** Only while it is `unknown`. */
  risk: CampaignPublicationRisk | null;
  /** The provider's id of the post. */
  providerPostId: string | null;
  url: string | null;
  /** Null until it is sent for the first time. */
  content: CampaignPublishedContent | null;
  /** Who asked for it. Null once that account is removed (H54). */
  author: CampaignAuthor | null;
  createdAt: string;
  /** When hackOS last called the provider with it. */
  sentAt: string | null;
  /** When hackOS learned how it ended. */
  finishedAt: string | null;
  /** The last one, on top of `content`. Null while nobody has corrected it. */
  correction: CampaignPublicationCorrection | null;
}

/** What a post says since somebody corrected it on the network. */
export interface CampaignPublicationCorrection {
  id: number;
  text: string;
  /** Null out of a forum. */
  title: string | null;
  /** Null while the network is asked, and false when it did not answer: nobody knows if it shows it. */
  isConfirmed: boolean | null;
  /** Null once that account is removed (H54). */
  author: CampaignAuthor | null;
  createdAt: string;
}

/** Only Discord lets hackOS change what is already out, and only a post it knows by its id. */
export const isCorrectable = ({
  status,
  providerPostId,
  content,
}: Pick<CampaignPublication, "status" | "providerPostId" | "content">): boolean =>
  status === "published" && providerPostId !== null && content?.channel.network === "discord";

/** The post as the network shows it now. */
export function withCorrection<T extends { text: string; thread?: CampaignThread }>(
  post: T,
  correction: CampaignPublicationCorrection | null | undefined,
): T {
  if (!correction) return post;
  const { text, title } = correction;
  return { ...post, text, ...(post.thread && title && { thread: { ...post.thread, title } }) };
}

export interface CampaignPublicationPage {
  items: CampaignPublication[];
  total: number;
}

/** Why a version cannot be rendered in a language (`details.problems`). */
export interface CampaignRenderProblem {
  language: Language;
  /** `language` when the version has no variant in it; `name` is then null. */
  part: "language" | "field" | "image";
  name: string | null;
  reason:
    | CampaignInputProblem["reason"]
    /** The image is not a file of this campaign. */
    | "not_found"
    /** It is a video. */
    | "not_image"
    /** It was rendered from a piece, which could reveal what this one does not declare. */
    | "not_uploaded"
    | "too_many_pixels"
    /** It tells a name its owner does not share (H18). */
    | "not_public";
  max?: number;
  allowed?: readonly string[];
}

/**
 * A language is listed when it has no variant or lacks a name another language has. Nothing
 * falls back to another language, so whoever renders or sends decides on this.
 */
export function missingCampaignPieceContent(
  content: CampaignPieceContent,
): CampaignPieceVersion["missing"] {
  const variants = Object.values(content);
  const gaps = (own: CampaignPieceVariant | undefined, kind: "fields" | "images"): string[] => {
    const names = new Set(variants.flatMap((variant) => Object.keys(variant[kind])));
    return [...names]
      .filter((name) => !own || !Object.hasOwn(own[kind], name))
      .sort((left, right) => left.localeCompare(right));
  };
  const missing: CampaignPieceVersion["missing"] = {};
  for (const language of LANGS) {
    const own = content[language];
    const fields = gaps(own, "fields");
    const images = gaps(own, "images");
    if (!own || fields.length > 0 || images.length > 0) missing[language] = { fields, images };
  }
  return missing;
}

export const CAMPAIGN_NETWORKS = ["instagram", "linkedin", "x", "discord"] as const;

export type CampaignNetwork = (typeof CAMPAIGN_NETWORKS)[number];

export const CAMPAIGN_PLACEMENTS = ["feed", "story", "reel"] as const;

export type CampaignPlacement = (typeof CAMPAIGN_PLACEMENTS)[number];

/** A social account of the organization connected at the provider, or a channel in Discord. */
export interface CampaignChannel {
  /** The provider's id. */
  id: string;
  network: CampaignNetwork;
  name: string;
  status: "connected" | "needs_reconnection";
  /** Only in a forum, where each post has a title and may have tags. */
  forum?: { tags: CampaignForumTag[]; needsTag: boolean };
  /** The ones a post there can notify, never everyone. Left out when there is none. */
  roles?: { id: string; name: string }[];
  /** Only in Discord. When it is false, `roles` lacks the ones that not everybody can mention. */
  canNotifyAll?: boolean;
}

/** A person of the server can be notified in any of its channels. */
export const canNotify = (
  { roles = [], canNotifyAll = false }: Pick<CampaignChannel, "roles" | "canNotifyAll">,
  { kind, id }: Pick<CampaignMention, "kind" | "id">,
): boolean => {
  if (kind === "person") return true;
  return kind === "all" ? canNotifyAll : roles.some((role) => role.id === id);
};

/** Why the channels of these networks are missing from the list. */
export interface CampaignChannelFailure {
  networks: CampaignNetwork[];
  code: ErrorReason;
  /** The environment variable to fix, when it is one. */
  variable?: string;
}

export interface CampaignChannelList {
  items: CampaignChannel[];
  /** Never all of them: when no provider answers, the request fails. */
  unavailable: CampaignChannelFailure[];
}

/** Where the campaigns of an edition publish in Discord. */
export interface DiscordServerSettings {
  serverId: string | null;
  /** Null when the deployment has no bot. */
  bot: {
    name: string;
    /** Where someone who runs a server lets the bot in, with the permissions it needs. */
    inviteUrl: string;
    /** The ones it is in. */
    servers: { id: string; name: string }[];
  } | null;
  roles: DiscordRoleSettings;
  /** Of the server that is saved. Null without one or if the bot is not there. */
  roleOptions: {
    roles: DiscordRoleOption[];
    /** The roles of hackOS that can have one in Discord: the visible ones and any already paired. */
    hackosRoles: { id: number; name: string }[];
    /** Only while the bot cannot manage roles: invites it again with that permission too. */
    inviteUrl: string | null;
    /** `DISCORD_CLIENT_SECRET` is not set. */
    needsSecret: boolean;
    /** False while Discord cannot call this hackOS: the commands do not work. */
    answersCommands: boolean;
    /** The address that Discord's portal does not have yet, or null when it has it. */
    missingRedirect: string | null;
  } | null;
}

/** Which role of the server each one gets (H43). */
export interface DiscordRoleSettings {
  /** Holding a role of hackOS (H8) gives its role in Discord. Two can give the same one. */
  pairs: { hackosRoleId: number; discordRoleId: string }[];
}

export interface DiscordRoleOption {
  id: string;
  name: string;
  /** `#rrggbb`, or null for a role without a color. */
  color: string | null;
  /** `above_bot`: Discord does not let the bot give it. `administrator`: it can, with a warning. */
  problem: "above_bot" | "administrator" | null;
}

export const canGiveDiscordRole = ({ problem }: Pick<DiscordRoleOption, "problem">): boolean =>
  problem !== "above_bot";

/** Somebody's Discord account and the roles that correspond to them in the edition's server (H43). */
export interface DiscordAccountStatus {
  /** False while the edition gives no roles. */
  isAvailable: boolean;
  /** Whether they can link an account, also while the edition gives no roles. */
  canLink: boolean;
  /** Null while they have not linked one. */
  username: string | null;
  /** The command that they used a moment ago and that waits for them to link it. */
  asked: "role" | "queue" | null;
  /** Opens their profile in Discord. Null while they have not linked one. */
  profileUrl: string | null;
  /** The event's server, in the channel where they used the command if it was a moment ago. */
  serverUrl: string | null;
  roles: {
    id: string;
    name: string;
    color: DiscordRoleOption["color"];
    /** `outside`: they are not in the server. `pending`: Discord could not, and hackOS tries again. */
    status: "given" | "pending" | "outside";
  }[];
}
