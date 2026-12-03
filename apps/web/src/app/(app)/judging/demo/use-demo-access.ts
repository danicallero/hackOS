import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ApiError } from "@/lib/api";
import { workspaceAccess } from "@/lib/judging-workspace";
import { useSessionContext } from "@/lib/session";

/** The demo is open to whoever can open Judging (H8). */
export function useCanUseJudging(): boolean {
  const { can, me } = useSessionContext();
  return workspaceAccess({
    operate: can(CAPABILITIES.QUEUE_OPERATE),
    judge: can(CAPABILITIES.JUDGE_PANEL),
    admin: can(CAPABILITIES.QUEUE_ADMIN),
    exportData: false,
    isEnterpriseJudge: me?.isEnterpriseJudge ?? false,
  }).canUse;
}

/** Only a transient failure is worth a Retry: network, rate limit or server. */
export function canRetry(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
}
