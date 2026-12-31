import type {
  CampaignCompanyReviewStatus,
  CompanyPostReview,
  CompanyPostReviewList,
} from "@hackos/shared/campaigns";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { api } from "@/lib/api";
import type { CampaignState } from "@/lib/campaign-delivery-copy";
import { viewedFileUrl } from "@/lib/viewed-file-url";

export const COMPANY_REVIEW_STATUS: Record<CampaignCompanyReviewStatus, CampaignState> = {
  pending: { tone: "info", label: "companyReviewPending", icon: ClockIcon },
  approved: { tone: "success", label: "companyReviewApproved" },
  changes_requested: { tone: "warning", label: "companyReviewChanges" },
};

const reviewsPath = (enterpriseId: number) => `/api/enterprises/${enterpriseId}/post-reviews`;

export type PostAnswer =
  | { decision: "approved" }
  | { decision: "changes_requested"; comment: string };

/** #2207: what a company sees of the posts it is asked about. */
export const companyPostsApi = {
  list: (enterpriseId: number, signal?: AbortSignal) =>
    api.get<CompanyPostReviewList>(reviewsPath(enterpriseId), { signal }),
  decide: (enterpriseId: number, { deliveryId, revision }: CompanyPostReview, answer: PostAnswer) =>
    api.post<CompanyPostReview>(`${reviewsPath(enterpriseId)}/${deliveryId}/decision`, {
      revision,
      ...answer,
    }),
};

export const companyPostFilePath = (enterpriseId: number, deliveryId: number, assetId: number) =>
  `${reviewsPath(enterpriseId)}/${deliveryId}/files/${assetId}`;

export const companyPostFileUrl = (...file: Parameters<typeof companyPostFilePath>) =>
  viewedFileUrl(companyPostFilePath(...file));
