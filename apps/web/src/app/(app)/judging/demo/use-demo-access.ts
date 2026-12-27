import { CAPABILITIES } from "@hackos/shared/capabilities";
import { workspaceAccess } from "@/lib/judging-workspace";
import { useSessionContext } from "@/lib/session";

/** H8 */
export function useCanUseJudging(): boolean {
  const { can, me } = useSessionContext();
  return workspaceAccess({
    operate: can(CAPABILITIES.QUEUE_OPERATE),
    judge: can(CAPABILITIES.JUDGE_PANEL),
    admin: can(CAPABILITIES.QUEUE_ADMIN),
    exportData: false,
    isSponsorRep: me?.isSponsorRep ?? false,
  }).canUse;
}

/** H44 */
export function useCanUseJudgingDemo(): boolean {
  const { canAny } = useSessionContext();
  const canJudge = useCanUseJudging();
  return canJudge || canAny(CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.CHALLENGES_MANAGE);
}
