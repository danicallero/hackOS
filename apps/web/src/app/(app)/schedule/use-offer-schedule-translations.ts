import { savedScheduleTexts } from "@hackos/shared/schedule-form";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import type { PublicScheduleItem } from "@/lib/logistics";

/** H48, H50 */
export function useOfferScheduleTranslations(onApproved: () => void) {
  const offer = useOfferTranslations();
  return (item: PublicScheduleItem) =>
    offer({
      type: "schedule",
      id: item.id,
      content: Object.fromEntries(savedScheduleTexts(item).map(({ key, values }) => [key, values])),
      detectSource: true,
      onApproved,
    });
}
