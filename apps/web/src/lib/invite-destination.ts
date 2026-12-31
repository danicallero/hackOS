import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import type { InviteKind } from "@/lib/types";

/** H9, H10, #188. */
export function destinationForKind(kind: InviteKind): string {
  if (kind === "participant") return "/my-applications";
  if (kind === "sponsor") return sponsorLogisticsHref("company");
  return "/event";
}
