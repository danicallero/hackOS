import { CAPABILITIES } from "@hackos/shared/capabilities";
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
