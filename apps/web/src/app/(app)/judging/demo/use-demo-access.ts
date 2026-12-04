import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ApiError } from "@/lib/api";
import { workspaceAccess } from "@/lib/judging-workspace";
import { useSessionContext } from "@/lib/session";

/** Whether the person can open the real Judging (H8). */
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

/** The demo is also for whoever writes judging forms, to try them (H44). */
export function useCanUseJudgingDemo(): boolean {
  const { canAny, me } = useSessionContext();
  const canJudge = useCanUseJudging();
  return (
    canJudge ||
    canAny(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.CHALLENGES_MANAGE) ||
    Boolean(me?.isSponsorRep)
  );
}

/** Only a transient failure is worth a Retry: network, rate limit or server. */
export function canRetry(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
}
