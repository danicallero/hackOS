import type {
  CampaignDelivery,
  CampaignDeliveryKind,
  CampaignDeliveryProblem,
  CampaignDeliveryStatus,
  CampaignNetwork,
  CampaignPlacement,
  CampaignPublication,
  CampaignPublicationStatus,
} from "@hackos/shared/campaigns";
import type {
  EmailContentFormat,
  EmailContentWarning,
  EmailContentWarningCode,
} from "@hackos/shared/email-content";
import type { Icon } from "@phosphor-icons/react";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { authorName } from "@/lib/campaign-pieces";
import { failedSchedule, waitingSchedule } from "@/lib/campaign-schedule";
import { SEND_STATUS } from "@/lib/campaign-send-copy";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { Tone } from "@/lib/tones";

export interface CampaignState {
  tone: Tone;
  label: MessageKey;
  /** In place of the mark of its tone. */
  icon?: Icon;
}

const DELIVERY_STATUS: Record<CampaignDeliveryStatus, CampaignState> = {
  draft: { tone: "neutral", label: "campaignDeliveryDraft" },
  approved: { tone: "success", label: "campaignDeliveryApproved" },
  canceled: { tone: "neutral", label: "campaignDeliveryCanceled" },
};

const POST_STATUS: typeof DELIVERY_STATUS = {
  ...DELIVERY_STATUS,
  approved: { tone: "success", label: "campaignPostDeliveryApproved" },
  canceled: { tone: "neutral", label: "campaignPostDeliveryCanceled" },
};

const PUBLICATION_STATUS: Record<CampaignPublicationStatus, CampaignState> = {
  scheduled: { tone: "info", label: "campaignPublicationScheduled", icon: ClockIcon },
  publishing: { tone: "info", label: "campaignPublicationPublishing" },
  accepted: { tone: "info", label: "campaignPublicationAccepted" },
  published: { tone: "success", label: "campaignPublicationPublished" },
  failed: { tone: "danger", label: "campaignPublicationFailed" },
  unknown: { tone: "warning", label: "campaignPublicationUnknown" },
  canceled: { tone: "neutral", label: "campaignPostDeliveryCanceled" },
};

export const publicationState = ({
  status,
  schedule,
}: Pick<CampaignPublication, "status" | "schedule">) =>
  // Asked to go out at once: a worker takes it in seconds.
  PUBLICATION_STATUS[status === "scheduled" && !schedule ? "publishing" : status];

/** A failure is about the revision that failed: once the post changes, its own state matters more. */
function publicationThatCounts({ publication, revision }: CampaignDelivery) {
  if (!publication || publication.status === "canceled") return null;
  return publication.status === "failed" && publication.revision !== revision ? null : publication;
}

/** How far it has got, which is one thing for whoever looks at it. */
export function deliveryState(delivery: CampaignDelivery): CampaignState {
  if (delivery.send) return SEND_STATUS[delivery.send.status];
  if (waitingSchedule(delivery))
    return { tone: "info", label: "campaignScheduled", icon: ClockIcon };
  if (failedSchedule(delivery)) return { tone: "danger", label: "campaignScheduleNotSent" };
  const publication = publicationThatCounts(delivery);
  if (publication) return publicationState(publication);
  return (delivery.kind === "social" ? POST_STATUS : DELIVERY_STATUS)[delivery.status];
}

/** What changes between an email and a post, when both screens say the same thing. */
const COPY = {
  create: ["newCampaignEmail", "newCampaignPost"],
  name: ["campaignEmailName", "campaignPostName"],
  created: ["campaignEmailCreated", "campaignPostCreated"],
  createFailed: ["couldNotCreateCampaignEmail", "couldNotCreateCampaignPost"],
  cancel: ["campaignEmailCancel", "campaignPostCancel"],
  cancelDesc: ["campaignEmailCancelDesc", "campaignPostCancelDesc"],
  keep: ["campaignEmailKeep", "campaignPostKeep"],
  wasCanceled: ["campaignEmailWasCanceled", "campaignPostWasCanceled"],
  cancelFailed: ["couldNotCancelCampaignEmail", "couldNotCancelCampaignPost"],
  wasDeleted: ["campaignEmailWasDeleted", "campaignPostWasDeleted"],
  deleteFailed: ["couldNotDeleteCampaignEmail", "couldNotDeleteCampaignPost"],
  isCanceled: ["campaignEmailIsCanceled", "campaignPostIsCanceled"],
  canceledUnsaved: ["campaignEmailCanceledUnsaved", "campaignPostCanceledUnsaved"],
  saved: ["campaignEmailSaved", "campaignPostSaved"],
  saveFailed: ["couldNotSaveCampaignEmail", "couldNotSaveCampaignPost"],
  saveAgain: ["campaignEmailSaveAgain", "campaignPostSaveAgain"],
  conflict: ["campaignEmailConflict", "campaignPostConflict"],
  conflictHint: ["campaignEmailConflictHint", "campaignPostConflictHint"],
  approve: ["campaignEmailApprove", "campaignPostApprove"],
  approveAgain: ["campaignEmailApproveAgain", "campaignPostApproveAgain"],
  wasApproved: ["campaignEmailWasApproved", "campaignPostWasApproved"],
  approveFailed: ["couldNotApproveCampaignEmail", "couldNotApproveCampaignPost"],
  approveResultDesc: ["campaignEmailApproveResultDesc", "campaignPostApproveResultDesc"],
  approveCompanyDesc: ["campaignEmailApproveCompanyDesc", "campaignPostApproveCompanyDesc"],
  approvedBy: ["campaignEmailApprovedBy", "campaignPostApprovedBy"],
  editingApproved: ["campaignEmailEditingApproved", "campaignPostEditingApproved"],
  keepApproval: ["campaignEmailKeepApproval", "campaignPostKeepApproval"],
  scheduledHint: ["campaignScheduledHint", "campaignPostScheduledHint"],
  wentOut: ["campaignEmailWasSent", "campaignPostWasPublished"],
} as const satisfies Record<string, readonly [email: MessageKey, post: MessageKey]>;

const copyOf = (column: 0 | 1) =>
  Object.fromEntries(Object.entries(COPY).map(([what, keys]) => [what, keys[column]])) as Record<
    keyof typeof COPY,
    MessageKey
  >;

export const DELIVERY_COPY: Record<CampaignDeliveryKind, ReturnType<typeof copyOf>> = {
  email: copyOf(0),
  social: copyOf(1),
};

/** Their own names, the same in every language. */
export const NETWORK: Record<CampaignNetwork, string> = {
  instagram: "Instagram",
  linkedin: "LinkedIn",
  x: "X",
  discord: "Discord",
};

/** What to call a channel where nothing can be published until someone fixes it. */
export const UNUSABLE_CHANNEL: Record<CampaignNetwork, MessageKey> = {
  instagram: "campaignPostChannelToReconnect",
  linkedin: "campaignPostChannelToReconnect",
  x: "campaignPostChannelToReconnect",
  discord: "campaignPostChannelNoPermission",
};

export const PLACEMENT: Record<CampaignPlacement, MessageKey> = {
  feed: "campaignPlacementFeed",
  story: "campaignPlacementStory",
  reel: "campaignPlacementReel",
};

export const DELIVERY_KIND: Record<CampaignDeliveryKind, MessageKey> = {
  email: "campaignDeliveryEmail",
  social: "campaignDeliverySocial",
};

/** Names of the formats themselves, the same in every language. */
export const EMAIL_FORMAT: Record<EmailContentFormat, string> = {
  markdown: "Markdown",
  html: "HTML",
};

export const deliveryProblemText = ({ reason }: CampaignDeliveryProblem, t: Translate): string =>
  t(`campaignDeliveryProblem_${reason}`);

export const emailWarningText = ({ code }: EmailContentWarning, t: Translate): string =>
  t(`campaignEmailWarning_${code satisfies EmailContentWarningCode}`);

/** Who approved it, or that their account is gone (H54). */
export const approverName = ({ approval }: CampaignDelivery, t: Translate): string =>
  authorName(approval?.by ?? null, t);

/** The approver can accept it, and the API asks for that (H45, H60). */
export const isConfirmable = ({ reason }: Pick<CampaignDeliveryProblem, "reason">): boolean =>
  reason === "result_not_public" || reason === "company_not_public";
